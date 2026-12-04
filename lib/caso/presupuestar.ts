// lib/caso/presupuestar.ts — PRESUPUESTAR UN CASO: el único sitio donde se presupuesta (orden de Juan, 4-dic-2026:
// «de todas las puertas, al mismo sitio»). Lectura única del lote (startReading) → buildLines por par →
// borrador anclado al caso con la guarda de 1 vivo por caso+par → aviso a staff. Nunca envía.
// Sin imports de servidor: la BD vive en presupuestar-server.ts (PresupuestarDeps).
import { buildLines, quotePayload, type LinesResult, type QuotePayload } from "../lectura-constructor/lines.ts";
import type { SourceRef } from "../lectura-constructor/run.ts";
import type { FileRow, LoteRow } from "../lectura-constructor/store.ts";
import type { WorkingDocument } from "../lectura-constructor/documents.ts";

export type Lectura = { lote: LoteRow; files: FileRow[]; documents: WorkingDocument[] };
export type Borrador = { quoteId: string; quoteNumber: string; netEur: number; totalEur: number };
export type Origen = "bandeja-email" | "bandeja-whatsapp";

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
  receivedAt: number;
};

export type PresupuestarDeps = {
  leer(input: PresupuestarInput): Promise<{ ok: true; lectura: Lectura } | { ok: false; motivo: string }>;
  /** Bajo el candado del hilo (caso|par): con presupuesto vivo, `{skip}`; si no, crea el borrador (send:false). */
  borrador(input: PresupuestarInput, payload: QuotePayload): Promise<Borrador | { skip: string } | { error: string }>;
  enlazar(lectura: Lectura, borrador: Borrador, payload: QuotePayload): Promise<void>;
  aviso(texto: string): Promise<void>;
};

export type ParPlan = { par: string; sourceLang: string; targetLang: string; lines: LinesResult; payload: QuotePayload | null };

export type ParResultado =
  | { par: string; estado: "borrador"; borrador: Borrador; lineas: number }
  | { par: string; estado: "vivo" | "a_mano"; detalle: string };

export type PresupuestarResultado =
  | { kind: "sin_lectura"; motivo: string }
  | { kind: "leido"; lectura: Lectura; pares: ParResultado[] };

export type BandejaLecturaModo = "off" | "shadow" | "on";
export function bandejaLecturaModo(raw: string | null | undefined): BandejaLecturaModo {
  const v = String(raw || "").trim().toLowerCase();
  return v === "shadow" || v === "on" ? v : "off";
}

export const SIEMPRE_BORRADOR = "presupuesto del caso: siempre borrador, revisar y enviar";

const code = (s: string | null | undefined) => String(s || "").trim().toLowerCase();

/** Un plan por idioma de origen de los documentos incluidos, hacia el destino leído. Precio solo de lib/dinero. */
export function planPorPar(l: Lectura): ParPlan[] {
  const target = code(l.lote.targetLang);
  const sources = [...new Set(l.documents.filter((d) => d.included).map((d) => code(d.sourceLang)))];
  return sources.map((s) => {
    const lines = buildLines(l.documents.filter((d) => d.included && code(d.sourceLang) === s), l.files, target, { contractBand: true });
    return { par: `${s}>${target}`.toUpperCase(), sourceLang: s, targetLang: target, lines, payload: quotePayload(lines) };
  });
}

export async function leerCaso(deps: Pick<PresupuestarDeps, "leer">, input: PresupuestarInput): Promise<{ ok: true; lectura: Lectura; planes: ParPlan[] } | { ok: false; motivo: string }> {
  if (input.archivos.length === 0) return { ok: false, motivo: "sin archivos" };
  const r = await deps.leer(input);
  if (!r.ok) return r;
  if (r.lectura.lote.status !== "ok") return { ok: false, motivo: `lectura «${r.lectura.lote.status}»${r.lectura.lote.detailEs ? `: ${r.lectura.lote.detailEs}` : ""}` };
  if (!/^[a-z]{2,3}$/.test(code(r.lectura.lote.targetLang))) return { ok: false, motivo: "la lectura no sabe a qué idioma se traduce" };
  return { ok: true, lectura: r.lectura, planes: planPorPar(r.lectura) };
}

export async function presupuestarCaso(deps: PresupuestarDeps, input: PresupuestarInput): Promise<PresupuestarResultado> {
  const leido = await leerCaso(deps, input);
  if (!leido.ok) return { kind: "sin_lectura", motivo: leido.motivo };
  const pares: ParResultado[] = [];
  for (const plan of leido.planes) {
    if (!plan.payload) {
      pares.push({ par: plan.par, estado: "a_mano", detalle: plan.lines.blockers.map((b) => b.detail).join("; ").slice(0, 200) || "sin líneas" });
      continue;
    }
    const b = await deps.borrador(input, plan.payload);
    if ("skip" in b) pares.push({ par: plan.par, estado: "vivo", detalle: b.skip });
    else if ("error" in b) pares.push({ par: plan.par, estado: "a_mano", detalle: b.error });
    else {
      await deps.enlazar(leido.lectura, b, plan.payload).catch((err) => console.error("[presupuestar] lote no enlazado", b.quoteId, err));
      pares.push({ par: plan.par, estado: "borrador", borrador: b, lineas: plan.payload.lines.length });
    }
  }
  const hechos = pares.filter((p): p is Extract<ParResultado, { estado: "borrador" }> => p.estado === "borrador");
  // Sin borrador el aviso lo da quien llama (su carril «a mano»): un solo SMS por petición.
  if (hechos.length) {
    const resto = pares.filter((p) => p.estado !== "borrador").map((p) => `${p.par}: ${"detalle" in p ? p.detalle : ""}`);
    await deps
      .aviso(
        `Presupuesto del caso (${input.origen}, borrador) para ${input.quien}: ${hechos.map((h) => `${h.borrador.quoteNumber} ${h.par} ${h.borrador.totalEur.toFixed(2)} € (${h.lineas} lín.)`).join(" · ")} — ${SIEMPRE_BORRADOR}${resto.length ? ` · a mano: ${resto.join("; ")}` : ""}`
      )
      .catch((err) => console.error("[presupuestar] aviso falló", err));
  }
  return { kind: "leido", lectura: leido.lectura, pares };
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
      lineas: p.lines.lines.map((l) => ({ descripcion: l.description, eur: l.unitPriceCents / 100 })),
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
