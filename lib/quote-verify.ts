// lib/quote-verify.ts — Líneas «por verificar» de un presupuesto (QuoteLine.verifyReasons). PURO.
// Candado único (lo aplica finalizeAndSendQuote): un actor system:* nunca envía un presupuesto con alguna línea marcada;
// el Enviar de una persona es la verificación y limpia las marcas.

export const VERIFY_BLOCK_CODE = "LINEAS_SIN_VERIFICAR";

type Marcable = { description: string; verifyReasons?: string[] | null };

export const isSystemActor = (actor: string | null | undefined) => {
  const a = String(actor || "").trim().toLowerCase();
  return a === "" || a.startsWith("system:");
};

export const lineasMarcadas = <L extends Marcable>(lines: readonly L[]): L[] => lines.filter((l) => (l.verifyReasons?.length ?? 0) > 0);

/** Texto corto de las marcas para avisos y motivos de «no sale solo». */
export function resumenMarcas(lines: readonly Marcable[]): string | null {
  const m = lineasMarcadas(lines);
  if (m.length === 0) return null;
  const motivos = [...new Set(m.flatMap((l) => l.verifyReasons ?? []))];
  return `${m.length} línea(s) por verificar: ${motivos.join(" · ")}`.slice(0, 300);
}

export type CandadoVerificacion = { action: "ok" } | { action: "block"; detail: string } | { action: "clear"; lines: number };

/** Sin marcas pasa cualquiera; con marcas, system:* (o actor vacío) se frena y una persona las limpia al enviar. */
export function candadoVerificacion(actor: string | null | undefined, lines: readonly Marcable[]): CandadoVerificacion {
  const resumen = resumenMarcas(lines);
  if (!resumen) return { action: "ok" };
  if (isSystemActor(actor)) return { action: "block", detail: `${resumen}. Revísalo y pulsa Enviar: no sale solo.` };
  return { action: "clear", lines: lineasMarcadas(lines).length };
}

type Clave = { description: string; sourceFileUrl?: string | null; pageStart?: number | null };
const clave = (l: Clave) => (l.sourceFileUrl ? `${l.sourceFileUrl}#${l.pageStart ?? ""}` : `d:${l.description.trim().toLowerCase()}`);

/** Guardar el presupuesto recrea las líneas: cada línea nueva hereda las marcas de la vieja del mismo documento
 *  (archivo + página; sin archivo, descripción). Una línea nueva sin pareja nace sin marca. */
export function heredarMarcas(antes: readonly (Clave & { verifyReasons?: string[] | null })[], despues: readonly Clave[]): string[][] {
  const pool = new Map<string, string[][]>();
  for (const l of antes) pool.set(clave(l), [...(pool.get(clave(l)) ?? []), l.verifyReasons ?? []]);
  return despues.map((l) => pool.get(clave(l))?.shift() ?? []);
}
