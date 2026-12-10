/** Attribution presets (?p=) shared by /presupuesto-instantaneo, the home entrance and /api/entrada. */
export const ENTRADA_SOURCES = ["regularizacion-2026", "uge-ce", "lavori", "precios", "whatsapp", "empresas"] as const;
export type EntradaSource = (typeof ENTRADA_SOURCES)[number];

export function sourceDe(p: string | null | undefined): EntradaSource | null {
  const k = (p ?? "").toLowerCase().trim();
  return (ENTRADA_SOURCES as readonly string[]).includes(k) ? (k as EntradaSource) : null;
}

const SOURCE_LABELS: Record<string, string> = { empresas: "Empresa / alianza" };

/** Origen tal como se enseña en la zona: con etiqueta si la tiene, si no el código. */
export function sourceLabel(source: string | null | undefined): string {
  const k = String(source || "").trim();
  return SOURCE_LABELS[k] ?? k;
}
