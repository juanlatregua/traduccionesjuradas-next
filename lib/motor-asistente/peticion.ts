import { createHash, timingSafeEqual } from "node:crypto";

export const MAX_ARCHIVOS = 40;
export const MAX_TEXTO = 2000;
export const MAX_CUERPO_BYTES = 256 * 1024;
const MAX_URL = 4096;
const MAX_NOMBRE = 200;
const MIEMBRO = /^[a-f0-9]{32}$/;
const HOSTS_POR_DEFECTO = ["wn84khe0mbw27abc.private.blob.vercel-storage.com"];
export const hostsPermitidos = (env = process.env.MOTOR_ASISTENTE_HOSTS) =>
  new Set((env ? env.split(",") : HOSTS_POR_DEFECTO).map((h) => h.trim().toLowerCase()).filter(Boolean));
const CLAVE = /^[A-Za-z0-9_.:-]{8,128}$/;
const IDIOMA = /^[a-z]{2}$/;
const SHA256 = /^[a-f0-9]{64}$/;

export type ArchivoEntrada = { url: string; nombre: string; tipo: string | null; sha256: string | null };
export type Peticion = {
  archivos: ArchivoEntrada[];
  texto: string | null;
  par: { origen: string | null; destino: string | null };
  idiomaCliente: string;
};
export type Rechazo = { status: number; error: string; limite?: string; max?: number; actual?: number };

export const esRechazo = (x: unknown): x is Rechazo => !!x && typeof x === "object" && "status" in x && "error" in x;
const rechazo = (status: number, error: string, extra: Partial<Rechazo> = {}): Rechazo => ({ status, error, ...extra });

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Two secrets at once (current and next) so lavori can rotate without cutting the service. */
export function checkAuth(header: string | null, secrets: string | undefined | (string | undefined)[]): Rechazo | null {
  const validos = (Array.isArray(secrets) ? secrets : [secrets]).filter((s): s is string => !!s);
  if (!validos.length) return rechazo(503, "Servicio no configurado.");
  const h = digest(header ?? "");
  const ok = validos.map((s) => timingSafeEqual(h, digest(`Bearer ${s}`))).some(Boolean);
  return ok ? null : rechazo(401, "No autorizado.");
}

export const secretosAsistente = () => [process.env.MOTOR_ASISTENTE_SECRET, process.env.MOTOR_ASISTENTE_SECRET_NEXT];

export function checkHeaders(get: (name: string) => string | null, { idempotencia = true } = {}): { miembroId: string; idempotencyKey: string } | Rechazo {
  const miembroId = (get("x-lavori-miembro") ?? "").trim();
  if (!MIEMBRO.test(miembroId)) return rechazo(400, "Falta la cabecera X-Lavori-Miembro o no es válida.");
  const idempotencyKey = (get("idempotency-key") ?? "").trim();
  if (idempotencia && !CLAVE.test(idempotencyKey)) return rechazo(400, "Falta la cabecera Idempotency-Key o no es válida.");
  return { miembroId, idempotencyKey };
}

function traeTarifa(x: unknown, depth = 0): boolean {
  if (!x || typeof x !== "object" || depth > 8) return false;
  if (Array.isArray(x)) return x.some((v) => traeTarifa(v, depth + 1));
  return Object.entries(x).some(([k, v]) => k.toLowerCase() === "tarifa" || traeTarifa(v, depth + 1));
}

function urlValida(raw: string, hosts = hostsPermitidos()): boolean {
  if (raw.length > MAX_URL) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return hosts.has(host);
}

const nombreDeUrl = (url: string) => {
  const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** Same name twice would make the files indistinguishable once read: the second one gets « (2)». */
export function nombresUnicos(nombres: string[]): string[] {
  const used = new Set<string>();
  return nombres.map((n) => {
    let name = n;
    for (let i = 2; used.has(name); i++) name = `${n} (${i})`;
    used.add(name);
    return name;
  });
}

const idioma = (v: unknown, campo: string): string | null | Rechazo => {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !IDIOMA.test(v.trim().toLowerCase())) return rechazo(400, `«${campo}» debe ser un código ISO 639-1 de dos letras.`);
  return v.trim().toLowerCase();
};

export function parseBody(raw: string): Peticion | Rechazo {
  if (Buffer.byteLength(raw) > MAX_CUERPO_BYTES) return rechazo(413, "El cuerpo de la petición es demasiado grande.", { limite: "cuerpo", max: MAX_CUERPO_BYTES });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rechazo(400, "JSON mal formado.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return rechazo(400, "El cuerpo debe ser un objeto JSON.");
  if (traeTarifa(body)) return rechazo(400, "No se admite el campo «tarifa»: el motor no recibe tarifas.");
  const b = body as Record<string, unknown>;

  if (!Array.isArray(b.archivos) || b.archivos.length === 0) return rechazo(400, "«archivos» debe ser una lista con al menos un archivo.");
  if (b.archivos.length > MAX_ARCHIVOS) {
    return rechazo(413, `Son ${b.archivos.length} archivos y se leen como máximo ${MAX_ARCHIVOS}.`, { limite: "archivos", max: MAX_ARCHIVOS, actual: b.archivos.length });
  }
  const archivos: ArchivoEntrada[] = [];
  for (const [i, a] of b.archivos.entries()) {
    if (!a || typeof a !== "object") return rechazo(400, `archivos[${i}] no es un objeto.`);
    const { url, nombre, tipo, sha256 } = a as Record<string, unknown>;
    if (typeof url !== "string" || !urlValida(url)) return rechazo(400, `archivos[${i}].url debe ser una URL https del almacenamiento autorizado.`);
    if (nombre !== undefined && nombre !== null && typeof nombre !== "string") return rechazo(400, `archivos[${i}].nombre debe ser texto.`);
    if (tipo !== undefined && tipo !== null && (typeof tipo !== "string" || tipo.length > 100)) return rechazo(400, `archivos[${i}].tipo debe ser un tipo MIME.`);
    if (sha256 !== undefined && sha256 !== null && (typeof sha256 !== "string" || !SHA256.test(sha256.toLowerCase()))) return rechazo(400, `archivos[${i}].sha256 debe ser un SHA-256 en hexadecimal.`);
    const name = (typeof nombre === "string" && nombre.trim() ? nombre.trim() : nombreDeUrl(url) || `archivo-${i + 1}`).slice(0, MAX_NOMBRE);
    archivos.push({ url, nombre: name, tipo: typeof tipo === "string" ? tipo : null, sha256: typeof sha256 === "string" ? sha256.toLowerCase() : null });
  }
  nombresUnicos(archivos.map((a) => a.nombre)).forEach((n, i) => (archivos[i].nombre = n));

  if (b.texto !== undefined && b.texto !== null && typeof b.texto !== "string") return rechazo(400, "«texto» debe ser texto.");
  const texto = typeof b.texto === "string" && b.texto.trim() ? b.texto.trim() : null;
  if (texto && texto.length > MAX_TEXTO) return rechazo(400, `«texto» pasa de ${MAX_TEXTO} caracteres.`);

  if (b.par !== undefined && b.par !== null && (typeof b.par !== "object" || Array.isArray(b.par))) return rechazo(400, "«par» debe ser un objeto { origen, destino }.");
  const par = (b.par ?? {}) as Record<string, unknown>;
  const origen = idioma(par.origen, "par.origen");
  if (esRechazo(origen)) return origen;
  const destino = idioma(par.destino, "par.destino");
  if (esRechazo(destino)) return destino;
  const cliente = idioma(b.idiomaCliente, "idiomaCliente");
  if (esRechazo(cliente)) return cliente;

  if (b.agenda !== undefined && b.agenda !== null) return rechazo(400, "«agenda» está reservada para la fase 3: enviad null.");

  return { archivos, texto, par: { origen, destino }, idiomaCliente: cliente ?? "es" };
}

/** Without the query string: a retry with the same key may carry freshly signed URLs for the same files. */
export function bodyHash(p: Peticion): string {
  const archivos = p.archivos.map((a) => {
    const u = new URL(a.url);
    return { ...a, url: `${u.origin}${u.pathname}` };
  });
  return createHash("sha256").update(JSON.stringify({ ...p, archivos })).digest("hex");
}

/** T1: no response of the service may be cached (they carry holder names). */
export function sinCache<A extends unknown[]>(h: (...a: A) => Promise<Response>): (...a: A) => Promise<Response> {
  return async (...a) => {
    const res = await h(...a);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
}
