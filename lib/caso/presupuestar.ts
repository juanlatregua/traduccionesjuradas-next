// lib/caso/presupuestar.ts — PRESUPUESTAR UN CASO: el único sitio donde se presupuesta (orden de Juan, 4-dic-2026:
// «de todas las puertas, al mismo sitio»). Lectura única del lote (startReading) → buildLines por par →
// borrador anclado al caso con la guarda de 1 vivo por caso+par → aviso a staff. Nunca envía.
// Sin imports de servidor: la BD vive en presupuestar-server.ts (PresupuestarDeps).
import { buildLines, quotePayload, type LinesResult, type QuotePayload } from "../lectura-constructor/lines.ts";
import type { SourceRef } from "../lectura-constructor/run.ts";
import type { FileRow, LoteRow } from "../lectura-constructor/store.ts";
import type { WorkingDocument } from "../lectura-constructor/documents.ts";
import { precioDeTarifa, type ClaveTarifa, type PrecioTarifa, type TarifaAprobada } from "../learned-rates-math.ts";
import { NO_JURADO_LANGS } from "../no-presupuestable.ts";
import { cierreDelPar, claveDeDocumento, learnedDe, type PreciosTarifario } from "./tarifario.ts";

export type Lectura = { lote: LoteRow; files: FileRow[]; documents: WorkingDocument[] };
export type Borrador = { quoteId: string; quoteNumber: string; netEur: number; totalEur: number };
export type Origen = "bandeja-email" | "bandeja-whatsapp" | "puerta";
/** Par no-FR valorado con el tarifario: jurado, plazo y margen real como autoQuoteFromPuertaSession. */
export type Tarifario = { miembroId: string | null; miembroNombre: string | null; deliveryTerm: string; marginPct: number };

export type PresupuestarInput = {
  casoId: string;
  /** Lote de la lectura (p. ej. exp:<ref>): los archivos de esta petición, no todos los del caso. */
  sessionKey: string | null;
  archivos: SourceRef[];
  origen: Origen;
  quien: string;
  expedienteRef: string;
  contacto: { email: string | null; phone: string | null; name: string | null };
  locale: "es" | "fr" | "en";
  notas: string | null;
  /** Idioma de destino que el cliente ya eligió (formulario de la puerta, servicio): la lectura lo sigue en vez de deducirlo. */
  destinoDeclarado?: string | null;
  receivedAt: number;
};

/** Solicitud de precio a ciegas para un par sin tarifa: documentos con nombre neutro, páginas y palabras; nunca nuestra cifra. */
export type PedidoPrecio = { par: string; sourceLang: string; targetLang: string; docs: { url: string; name: string; hash: string | null }[]; words: number | null };
export type PedidoResultado = { ok: true; ref: string; nombres: string[]; repetido: boolean } | { ok: false; error: string };
/** Documento valorado por el tarifario en un borrador: la muestra `auto_quote`. */
export type Muestra = { clave: ClaveTarifa; precio: Extract<PrecioTarifa<TarifaAprobada>, { ok: true }> };

export type PresupuestarDeps = {
  leer(input: PresupuestarInput): Promise<{ ok: true; lectura: Lectura } | { ok: false; motivo: string }>;
  /** Bajo el candado del hilo (caso|par): con presupuesto vivo, `{skip}`; si no, crea el borrador (send:false). */
  borrador(input: PresupuestarInput, payload: QuotePayload, tarifario: Tarifario | null): Promise<Borrador | { skip: string } | { error: string }>;
  /** Tarifa APPROVED de una clave (findApprovedRate). Sin ella, los pares no-FR van a mano. */
  tarifa?(clave: ClaveTarifa): Promise<TarifaAprobada | null>;
  enlazar(lectura: Lectura, borrador: Borrador, payload: QuotePayload): Promise<void>;
  aviso(texto: string): Promise<void>;
  /** Riesgo de conteo por URL de archivo (price_risk del análisis): esos documentos no se tarifican. */
  riesgo?(urls: string[]): Promise<Map<string, string>>;
  /** Par sin tarifa con jurado en lavori: solicitud de precio (carril por defecto, idempotente). Sin ella, el par va a mano. */
  pedirPrecio?(input: PresupuestarInput, pedido: PedidoPrecio): Promise<PedidoResultado>;
  /** Alarma a Juan por dos canales: un par sin presupuesto ni solicitud (sin acuse al cliente). */
  alarma?(texto: string): Promise<void>;
  muestras?(borrador: Borrador, muestras: Muestra[]): Promise<void>;
};

export type ParPlan = { par: string; sourceLang: string; targetLang: string; lines: LinesResult; payload: QuotePayload | null; tarifario: Tarifario | null };

export type ParResultado =
  | { par: string; estado: "borrador"; borrador: Borrador; lineas: number }
  | { par: string; estado: "solicitud"; ref: string; nombres: string[]; repetido: boolean; detalle: string }
  | { par: string; estado: "vivo" | "a_mano" | "sin_solicitud"; detalle: string };

export type PresupuestarResultado =
  | { kind: "sin_lectura"; motivo: string }
  | { kind: "leido"; lectura: Lectura; pares: ParResultado[] };

/** Destino que eligió el cliente en la puerta: solo si todos sus documentos dicen el mismo y es un código real. */
export function destinoDeclarado(docs: readonly { targetLanguage: string | null }[]): string | null {
  const set = new Set(docs.map((d) => String(d.targetLanguage || "").trim().toLowerCase()));
  if (set.size !== 1) return null;
  const [l] = [...set];
  return /^[a-z]{2,3}$/.test(l) ? l : null;
}

export type BandejaLecturaModo = "off" | "shadow" | "on";
/** BANDEJA_LECTURA y PUERTA_LECTURA: off (por defecto) | shadow | on. */
export function bandejaLecturaModo(raw: string | null | undefined): BandejaLecturaModo {
  const v = String(raw || "").trim().toLowerCase();
  return v === "shadow" || v === "on" ? v : "off";
}
export const puertaLecturaModo = bandejaLecturaModo;

/** Quién pone precio a un par sin tarifa: la casa (francés, Juan), lavori, o nadie sabe aún (idioma sin leer). */
export type CarrilSinTarifa = { kind: "casa" } | { kind: "lavori"; par: string } | { kind: "sin_jurado" } | { kind: "desconocido" };
export function carrilSinTarifa(sourceLang: string | null | undefined, targetLang: string | null | undefined): CarrilSinTarifa {
  const s = code(sourceLang);
  const t = code(targetLang);
  const ok = (x: string) => /^[a-z]{2,3}$/.test(x) && x !== "unknown";
  if (!ok(s) || !ok(t) || s === t) return { kind: "desconocido" };
  if (s === "fr" || t === "fr") return { kind: "casa" };
  if (NO_JURADO_LANGS.has(s) || NO_JURADO_LANGS.has(t)) return { kind: "sin_jurado" };
  return { kind: "lavori", par: `${s}>${t}`.toUpperCase() };
}

/** Acuse al cliente sin precio: «lo estamos revisando» solo si el precio lo pone Juan; fuera de la casa, solo con solicitud a lavori hecha. */
export type AcuseSinPrecio = "revisando" | "precio_pedido" | "sin_acuse";
export function acuseSinPrecio(carril: CarrilSinTarifa, solicitud: { ok: boolean } | null): AcuseSinPrecio {
  if (carril.kind !== "lavori") return "revisando";
  return solicitud?.ok ? "precio_pedido" : "sin_acuse";
}

/** Lo que viaja al jurado de un par: los archivos de sus documentos incluidos, nombre neutro, palabras. */
export function pedidoDelPar(l: Lectura, plan: Pick<ParPlan, "par" | "sourceLang" | "targetLang">): PedidoPrecio {
  const docs = l.documents.filter((d) => d.included && code(d.sourceLang) === plan.sourceLang);
  const porArchivo = new Map<number, string>();
  for (const d of docs) for (const p of [...d.parts, ...d.annexes.flatMap((a) => a.parts)]) if (!porArchivo.has(p.fileIndex)) porArchivo.set(p.fileIndex, d.typeLabelEs || "documento");
  const files = l.files.filter((f) => f.url && f.position != null && porArchivo.has(f.position));
  const words = docs.reduce((a, d) => a + (d.words > 0 ? d.words : 0), 0);
  return {
    par: plan.par,
    sourceLang: plan.sourceLang,
    targetLang: plan.targetLang,
    docs: files.map((f) => ({ url: f.url!, name: porArchivo.get(f.position!)!, hash: f.sha256 })),
    words: words || null,
  };
}

export const SIEMPRE_BORRADOR = "presupuesto del caso: siempre borrador, revisar y enviar";

const code = (s: string | null | undefined) => String(s || "").trim().toLowerCase();

const esFrEs = (s: string, t: string) => s === "fr" && t === "es";

/** Precio del tarifario de cada documento incluido fuera de fr>es (clave → tarifa → precioDeTarifa). */
export async function preciosDelLote(tarifa: NonNullable<PresupuestarDeps["tarifa"]>, l: Lectura, riesgo: Map<string, string> = new Map()): Promise<PreciosTarifario> {
  const target = code(l.lote.targetLang);
  const precios: PreciosTarifario = new Map();
  for (const d of l.documents) {
    if (!d.included || esFrEs(code(d.sourceLang), target)) continue;
    const enRiesgo = archivosDe(d, l).map((u) => riesgo.get(u)).find(Boolean);
    if (enRiesgo) {
      precios.set(d.id, { ok: false, reason: `riesgo de conteo/precio (${enRiesgo})` });
      continue;
    }
    const c = claveDeDocumento(d, target);
    precios.set(d.id, c.ok ? precioDeTarifa(c.clave, await tarifa(c.clave)) : { ok: false, reason: c.reason });
  }
  return precios;
}

function archivosDe(d: Lectura["documents"][number], l: Lectura): string[] {
  const idx = new Set([...d.parts, ...d.annexes.flatMap((a) => a.parts)].map((p) => p.fileIndex));
  return l.files.filter((f) => f.url && f.position != null && idx.has(f.position)).map((f) => f.url!);
}

/** Un plan por idioma de origen de los documentos incluidos, hacia el destino leído. fr>es de lib/dinero; el resto, del tarifario. */
export function planPorPar(l: Lectura, precios: PreciosTarifario = new Map()): ParPlan[] {
  const target = code(l.lote.targetLang);
  const sources = [...new Set(l.documents.filter((d) => d.included).map((d) => code(d.sourceLang)))];
  return sources.map((s) => {
    const docs = l.documents.filter((d) => d.included && code(d.sourceLang) === s);
    const frEs = esFrEs(s, target);
    let lines = buildLines(docs, l.files, target, { contractBand: true, ...(frEs ? {} : { learned: learnedDe(precios) }) });
    let payload = quotePayload(lines);
    let tarifario: Tarifario | null = null;
    if (payload && !frEs) {
      const cierre = lines.lines.every((x) => x.priceSource === "learned_rate") ? cierreDelPar(docs.map((d) => d.id), precios) : { ok: false as const, reason: "líneas sin tarifa aprendida" };
      if (cierre.ok) tarifario = { miembroId: cierre.miembroId, miembroNombre: cierre.miembroNombre, deliveryTerm: cierre.deliveryTerm, marginPct: cierre.marginPct };
      else {
        lines = { ...lines, blockers: [...lines.blockers, { documentId: null, label: "Tarifario", detail: cierre.reason }] };
        payload = null;
      }
    }
    return { par: `${s}>${target}`.toUpperCase(), sourceLang: s, targetLang: target, lines, payload, tarifario };
  });
}

export async function leerCaso(
  deps: Pick<PresupuestarDeps, "leer" | "tarifa" | "riesgo">,
  input: PresupuestarInput
): Promise<{ ok: true; lectura: Lectura; planes: ParPlan[]; precios: PreciosTarifario } | { ok: false; motivo: string }> {
  if (input.archivos.length === 0) return { ok: false, motivo: "sin archivos" };
  const r = await deps.leer(input);
  if (!r.ok) return r;
  if (r.lectura.lote.status !== "ok") return { ok: false, motivo: `lectura «${r.lectura.lote.status}»${r.lectura.lote.detailEs ? `: ${r.lectura.lote.detailEs}` : ""}` };
  if (!/^[a-z]{2,3}$/.test(code(r.lectura.lote.targetLang))) return { ok: false, motivo: "la lectura no sabe a qué idioma se traduce" };
  const riesgo = deps.riesgo ? await deps.riesgo(r.lectura.files.map((f) => f.url).filter((u): u is string => Boolean(u))) : undefined;
  const precios = deps.tarifa ? await preciosDelLote(deps.tarifa.bind(deps), r.lectura, riesgo) : new Map();
  return { ok: true, lectura: r.lectura, planes: planPorPar(r.lectura, precios), precios };
}

export async function presupuestarCaso(deps: PresupuestarDeps, input: PresupuestarInput): Promise<PresupuestarResultado> {
  const leido = await leerCaso(deps, input);
  if (!leido.ok) return { kind: "sin_lectura", motivo: leido.motivo };
  const pares: ParResultado[] = [];
  for (const plan of leido.planes) {
    let detalle: string;
    if (!plan.payload) detalle = plan.lines.blockers.map((b) => b.detail).join("; ").slice(0, 200) || "sin líneas";
    else {
      const b = await deps.borrador(input, plan.payload, plan.tarifario);
      if ("skip" in b) {
        pares.push({ par: plan.par, estado: "vivo", detalle: b.skip });
        continue;
      }
      if (!("error" in b)) {
        await deps.enlazar(leido.lectura, b, plan.payload).catch((err) => console.error("[presupuestar] lote no enlazado", b.quoteId, err));
        if (plan.tarifario && deps.muestras) await deps.muestras(b, muestrasDelPar(leido.lectura, plan, leido.precios)).catch((err) => console.error("[presupuestar] muestras", b.quoteId, err));
        pares.push({ par: plan.par, estado: "borrador", borrador: b, lineas: plan.payload.lines.length });
        continue;
      }
      detalle = b.error;
    }
    const carril = carrilSinTarifa(plan.sourceLang, plan.targetLang);
    if (carril.kind !== "lavori" || !deps.pedirPrecio) {
      pares.push({ par: plan.par, estado: "a_mano", detalle });
      continue;
    }
    const pedido = pedidoDelPar(leido.lectura, plan);
    const s = pedido.docs.length ? await deps.pedirPrecio(input, pedido).catch((err): PedidoResultado => ({ ok: false, error: String(err?.message || err) })) : ({ ok: false, error: "sin archivos que enviar" } as const);
    if (s.ok) pares.push({ par: plan.par, estado: "solicitud", ref: s.ref, nombres: s.nombres, repetido: s.repetido, detalle });
    else pares.push({ par: plan.par, estado: "sin_solicitud", detalle: `${detalle} · solicitud a lavori fallida: ${s.error}`.slice(0, 300) });
  }
  const hechos = pares.filter((p): p is Extract<ParResultado, { estado: "borrador" }> => p.estado === "borrador");
  const pedidas = pares.filter((p): p is Extract<ParResultado, { estado: "solicitud" }> => p.estado === "solicitud");
  const fallidas = pares.filter((p) => p.estado === "sin_solicitud");
  if (fallidas.length && deps.alarma) {
    await deps
      .alarma(`⚠ ${input.quien} (${input.origen}): ${fallidas.map((p) => `${p.par} sin presupuesto y SIN solicitud a lavori (${"detalle" in p ? p.detalle : ""})`).join(" · ")}. El cliente NO tiene acuse: pon precio o pide precio a mano.`)
      .catch((err) => console.error("[presupuestar] alarma falló", err));
  }
  // Sin borrador ni solicitud el aviso lo da quien llama (su carril «a mano»): un solo SMS por petición.
  if (hechos.length || pedidas.length) {
    const resto = pares.filter((p) => p.estado === "vivo" || p.estado === "a_mano").map((p) => `${p.par}: ${"detalle" in p ? p.detalle : ""}`);
    const partes = [
      ...(hechos.length ? [`Presupuesto del caso (${input.origen}, borrador) para ${input.quien}: ${hechos.map((h) => `${h.borrador.quoteNumber} ${h.par} ${h.borrador.totalEur.toFixed(2)} € (${h.lineas} lín.)`).join(" · ")} — ${SIEMPRE_BORRADOR}`] : []),
      ...(pedidas.length ? [`${hechos.length ? "" : `Caso (${input.origen}) de ${input.quien}: `}precio pedido a lavori ${pedidas.map((p) => `${p.par} ${p.ref}${p.repetido ? " (la misma de antes)" : ""} → ${p.nombres.join(", ") || "jurado"}`).join(" · ")}`] : []),
    ];
    await deps.aviso(`${partes.join(" · ")}${resto.length ? ` · a mano: ${resto.join("; ")}` : ""}`).catch((err) => console.error("[presupuestar] aviso falló", err));
  }
  return { kind: "leido", lectura: leido.lectura, pares };
}

function muestrasDelPar(l: Lectura, plan: ParPlan, precios: PreciosTarifario): Muestra[] {
  const out: Muestra[] = [];
  for (const d of l.documents) {
    if (!d.included || code(d.sourceLang) !== plan.sourceLang) continue;
    const c = claveDeDocumento(d, plan.targetLang);
    const p = precios.get(d.id);
    if (c.ok && p?.ok) out.push({ clave: c.clave, precio: p });
  }
  return out;
}

export type ResumenCamino = { totalEur: number | null; lineas: { descripcion: string; eur: number }[]; detalle: string };

/** Lo que el camino nuevo habría montado por par (modo sombra: nada se crea). */
export function resumenNuevo(r: Awaited<ReturnType<typeof leerCaso>>): Record<string, unknown> {
  if (!r.ok) return { error: r.motivo };
  return {
    loteId: r.lectura.lote.id,
    pares: r.planes.map((p) => ({
      par: p.par,
      totalEur: p.lines.totals ? p.lines.totals.subtotal / 100 : null,
      lineas: p.lines.lines.map((l) => ({ descripcion: l.description, eur: l.unitPriceCents / 100, ...(l.priceSource === "learned_rate" && l.cost.known ? { costeEur: l.cost.baseCents / 100 } : {}) })),
      ...(p.tarifario ? { jurado: p.tarifario.miembroNombre, plazo: p.tarifario.deliveryTerm, margenPct: p.tarifario.marginPct } : {}),
      bloqueos: p.lines.blockers.map((b) => b.detail),
    })),
  };
}

/** Modo sombra: el camino viejo decide y su resultado sale intacto; luego se lee y se compara en un evento del caso. */
export async function conSombra<O>(
  viejo: () => Promise<O>,
  sombra: { hayTiempo(): boolean; leer(): ReturnType<typeof leerCaso>; resumenViejo(o: O): Promise<ResumenCamino>; evento(payload: Record<string, unknown>): Promise<void> }
): Promise<O> {
  const out = await viejo();
  try {
    if (!sombra.hayTiempo()) await sombra.evento({ omitido: "sin tiempo en esta pasada" });
    else {
      const [nuevo, antes] = await Promise.all([sombra.leer(), sombra.resumenViejo(out)]);
      await sombra.evento({ viejo: antes, nuevo: resumenNuevo(nuevo) });
    }
  } catch (err) {
    console.error("[presupuestar] sombra falló", err);
  }
  return out;
}
