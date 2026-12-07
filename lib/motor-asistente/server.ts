import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { DEFAULT_LIMITS, MAX_BUSY_RETRIES, readBatch, type Reading, type SourceFile } from "@/lib/lectura/index.ts";
import { explicitRssCeilingMb } from "@/lib/lectura-constructor/flag.ts";
import { READ_DEADLINE_MS } from "@/lib/lectura-constructor/run.ts";
import { ACTIVA_MS, inicioDelDia, type Uso } from "./cupos.ts";
import { ACTIVAS, type Estado } from "./barrido.ts";
import { caducada, cifrar, claveResultado, descifrar } from "./cifrado.ts";
import type { Peticion, Rechazo } from "./peticion.ts";
import { errorDeLectura, resumenDe, salidaDeLectura, type ErrorLectura, type Salida } from "./salida.ts";

/** Contract §5: past 290 s the reading is given up as «timeout». */
export const TOPE_MS = 290_000;
const DESCARGA_MS = 30_000;
const ESPERA_OCUPADO_MS = [5_000, 15_000];

export type Guardado = { resultado?: Salida; error?: ErrorLectura };

export function motorListo(): Rechazo | null {
  if (explicitRssCeilingMb() === null) return { status: 503, error: "El motor no está configurado en este servidor (falta LECTURA_RSS_CEILING_MB)." };
  if (!process.env.ANTHROPIC_API_KEY) return { status: 503, error: "El motor no está configurado en este servidor (falta la clave del modelo)." };
  return null;
}

export async function usoDe(miembroId: string, now: Date): Promise<Uso> {
  const hoy = { gte: inicioDelDia(now) };
  const [activasMiembro, hoyMiembro, hoyTotal] = await Promise.all([
    prisma.asistenteLectura.count({ where: { miembroId, estado: { in: ACTIVAS }, createdAt: { gt: new Date(now.getTime() - ACTIVA_MS) } } }),
    prisma.asistenteLectura.count({ where: { miembroId, createdAt: hoy, estado: { not: "error" } } }),
    prisma.asistenteLectura.count({ where: { createdAt: hoy, estado: { not: "error" } } }),
  ]);
  return { activasMiembro, hoyMiembro, hoyTotal };
}

export class DescargaError extends Error {
  constructor(readonly status: 413 | 422, message: string, readonly extra: Partial<Rechazo> = {}) {
    super(message);
  }
}

async function descargar(url: string, nombre: string, room: number): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(DESCARGA_MS) });
  } catch {
    throw new DescargaError(422, `«${nombre}»: no se pudo descargar (tiempo agotado o URL inalcanzable).`);
  }
  if (!res.ok || !res.body) throw new DescargaError(422, `«${nombre}»: la URL responde ${res.status} (¿caducada?).`);
  if (!res.url.startsWith("https://")) throw new DescargaError(422, `«${nombre}»: la URL redirige fuera de https.`);
  const max = DEFAULT_LIMITS.maxRequestBytes;
  const tooBig = () => new DescargaError(413, `Los archivos pasan de ${max / 1024 / 1024} MB en total.`, { limite: "bytes", max });
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > room) {
    await res.body.cancel().catch(() => {});
    throw tooBig();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > room) {
      await reader.cancel().catch(() => {});
      throw tooBig();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  return bytes;
}

/** Downloads every file once, in memory, within the batch byte limit; nothing is stored. */
export async function descargarTodo(p: Peticion): Promise<SourceFile[]> {
  const out: SourceFile[] = [];
  let used = 0;
  for (const a of p.archivos) {
    const bytes = await descargar(a.url, a.nombre, DEFAULT_LIMITS.maxRequestBytes - used);
    used += bytes.length;
    if (a.sha256 && createHash("sha256").update(bytes).digest("hex") !== a.sha256) {
      throw new DescargaError(422, `«${a.nombre}»: el SHA-256 no coincide con el declarado.`);
    }
    out.push({ name: a.nombre, mimeType: a.tipo, bytes });
  }
  return out;
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function leer(files: SourceFile[], p: Peticion, receivedAt: number): Promise<Reading> {
  const ceiling = explicitRssCeilingMb();
  if (ceiling === null) throw new Error("falta LECTURA_RSS_CEILING_MB");
  const context = { clientMessage: p.texto, declaredSourceLang: p.par.origen, declaredTargetLang: p.par.destino, clientLang: p.idiomaCliente };
  const deadlineAt = receivedAt + READ_DEADLINE_MS;
  for (let attempt = 0; ; attempt++) {
    const r = await readBatch(files, context, { attempt, deadlineAt, limits: { ...DEFAULT_LIMITS, rssCeilingMb: ceiling } });
    const wait = ESPERA_OCUPADO_MS[attempt];
    if (r.status !== "busy" || attempt >= MAX_BUSY_RETRIES || wait === undefined || Date.now() + wait > deadlineAt) return r;
    await espera(wait);
  }
}

function conTope<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<"timeout">((r) => (timer = setTimeout(() => r("timeout"), Math.max(0, ms))));
  return Promise.race([p, tope]).finally(() => clearTimeout(timer));
}

/** Background part of the POST: read, store usage (no names, no content) and the encrypted result. */
export async function procesar(id: string, files: SourceFile[], p: Peticion, receivedAt: number): Promise<void> {
  const key = claveResultado(process.env.MOTOR_ASISTENTE_RESULT_KEY || process.env.MOTOR_ASISTENTE_SECRET!);
  await prisma.asistenteLectura.update({ where: { id }, data: { estado: "leyendo" } });

  let estado: Estado;
  let guardado: Guardado;
  let resumen = { paginas: null as number | null, documentos: null as number | null, costCents: null as number | null, ms: null as number | null };
  try {
    const r = await conTope(leer(files, p, receivedAt), receivedAt + TOPE_MS - Date.now());
    if (r === "timeout") {
      estado = "error";
      guardado = { error: { codigo: "timeout", motivo: `La lectura pasó de ${TOPE_MS / 1000} s.` } };
      resumen.ms = Date.now() - receivedAt;
    } else {
      resumen = resumenDe(r);
      if (r.status === "ok" || r.status === "nothing_to_translate") {
        estado = "listo";
        guardado = { resultado: salidaDeLectura(r, { nombres: p.archivos.map((a) => a.nombre), par: p.par, idiomaCliente: p.idiomaCliente }) };
      } else {
        estado = "error";
        guardado = { error: errorDeLectura(r) };
      }
    }
  } catch (err) {
    console.error("[motor-asistente] lectura falló", id, err instanceof Error ? err.message : err);
    estado = "error";
    guardado = { error: { codigo: "fallo_lectura", motivo: "Fallo inesperado al leer." } };
  }

  const uso = { estado, ...resumen, error: guardado.error?.codigo ?? null };
  const conResultado = await prisma.asistenteLectura.updateMany({
    where: { id, expiresAt: { gt: new Date() } },
    data: { ...uso, resultadoCifrado: cifrar(guardado, key, id) },
  });
  if (conResultado.count === 0) await prisma.asistenteLectura.update({ where: { id }, data: { ...uso, resultadoCifrado: null } });
}

export type Fila = { id: string; estado: string; error: string | null; resultadoCifrado: Uint8Array | null; expiresAt: Date; createdAt: Date };

export type Respuesta = { status: number; body: Record<string, unknown> };

const CADUCADO: Respuesta = { status: 410, body: { estado: "caducado", error: { motivo: "El resultado ha caducado (50 min) o se ha borrado." } } };

/** GET: state of a reading; an expired result is wiped on the spot. */
export async function consultar(fila: Fila, now: Date): Promise<Respuesta> {
  if (caducada(fila.expiresAt, now)) {
    if (fila.resultadoCifrado) await prisma.asistenteLectura.update({ where: { id: fila.id }, data: { resultadoCifrado: null } });
    return CADUCADO;
  }
  if (ACTIVAS.includes(fila.estado as Estado)) {
    if (now.getTime() - fila.createdAt.getTime() > ACTIVA_MS) {
      return { status: 200, body: { estado: "error", error: { codigo: "interrumpida", motivo: "La lectura se interrumpió: repetidla con otra Idempotency-Key." } } };
    }
    return { status: 200, body: { estado: fila.estado } };
  }
  if (!fila.resultadoCifrado) return CADUCADO;
  let guardado: Guardado;
  try {
    guardado = descifrar<Guardado>(fila.resultadoCifrado, claveResultado(process.env.MOTOR_ASISTENTE_RESULT_KEY || process.env.MOTOR_ASISTENTE_SECRET!), fila.id);
  } catch {
    return CADUCADO;
  }
  return fila.estado === "listo" ? { status: 200, body: { estado: "listo", resultado: guardado.resultado } } : { status: 200, body: { estado: "error", error: guardado.error } };
}

const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");
type Contexto = { waitUntil?: (p: Promise<unknown>) => void };

/**
 * Same mechanism as `waitUntil` from @vercel/functions (not installed): the Vercel runtime keeps the function alive
 * until the promise settles, up to maxDuration. Without that context (local dev) it returns false.
 */
export function enSegundoPlano(p: Promise<unknown>): boolean {
  const ctx = (globalThis as unknown as Record<symbol, { get?: () => Contexto | undefined } | undefined>)[REQUEST_CONTEXT]?.get?.();
  if (!ctx?.waitUntil) return false;
  ctx.waitUntil(p);
  return true;
}
