// lib/caso/tarifario.ts — Pares no-FR del caso con el tarifario aprendido (misma regla que autoQuoteFromPuertaSession:
// precioDeTarifa + cierreTarifario de lib/learned-rates-math). PURO: la tarifa la trae quien llama.
import { cierreTarifario, normalizeDocType, precioDeTarifa, type CierreTarifario, type ClaveTarifa, type PrecioTarifa, type TarifaAprobada } from "../learned-rates-math.ts";
import { NO_JURADO_LANGS } from "../no-presupuestable.ts";
import type { LearnedPrice } from "../lectura-constructor/lines.ts";
import type { WorkingDocument } from "../lectura-constructor/documents.ts";

const code = (s: string | null | undefined) => String(s || "").trim().toLowerCase();

/** Tipos que infracuentan (mismo criterio que lib/ai/price-risk): nunca solos. */
const RIESGO_TIPOS = new Set(["tax_return", "payslip", "company_registration", "apostille"]);

/** Lo único que la lectura objeta a todo par no-FR (no hay tarifa francesa): no es una duda del documento. */
const SIN_TARIFA_FR = new Set(["pair_without_tariff", "no_tariff", "two_sided"]);

export type ClaveDoc = { ok: true; clave: ClaveTarifa } | { ok: false; reason: string };

/** Clave de tarifa de un documento leído hacia `target`, o por qué no se tarifica solo. fr>es no pasa por aquí. */
export function claveDeDocumento(d: WorkingDocument, target: string): ClaveDoc {
  const source = code(d.sourceLang);
  const t = code(target);
  if (source !== "es" && t !== "es") return { ok: false, reason: `${source}>${t}: par sin español` };
  const lang = source === "es" ? t : source;
  if (!/^[a-z]{2,3}$/.test(lang) || lang === "es") return { ok: false, reason: `idioma «${lang}» desconocido` };
  if (lang === "fr") return { ok: false, reason: "español→francés: precio de Juan" };
  if (NO_JURADO_LANGS.has(lang)) return { ok: false, reason: `idioma sin jurado (${lang})` };
  if (d.isBilingualDuplicate) return { ok: false, reason: "documento bilingüe: el conteo se divide" };
  if (d.wordsBasis === "estimated") return { ok: false, reason: "conteo extrapolado, no contado" };
  if (RIESGO_TIPOS.has(code(d.type))) return { ok: false, reason: `tipo ${code(d.type)}: riesgo de conteo` };
  const duda = d.reasons.find((r) => !SIN_TARIFA_FR.has(r.code));
  if (duda) return { ok: false, reason: `lectura con dudas (${duda.detail})` };
  return {
    ok: true,
    clave: {
      lang,
      direction: source === "es" ? "from_es" : "to_es",
      docType: normalizeDocType(d.type),
      apostille: code(d.type) === "apostille" || d.apostille !== null,
      words: d.words > 0 ? d.words : null,
      pages: d.pageCount > 0 ? d.pageCount : null,
    },
  };
}

export type PreciosTarifario = Map<string, PrecioTarifa>;

/** Lo que el tarifario dice de un documento, en el idioma de buildLines. */
export function learnedDe(precios: PreciosTarifario) {
  return (d: WorkingDocument): LearnedPrice => {
    const p = precios.get(d.id);
    if (!p) return { kind: "noTariff", reason: "sin consultar el tarifario" };
    if (!p.ok) return { kind: "noTariff", reason: p.reason };
    return { kind: "priced", cents: p.clientCents, costCents: p.costCents, why: [`tarifario: coste ${(p.costCents / 100).toFixed(2)} €`] };
  };
}

/** Cierre del par: un jurado, tope, plazo y margen; solo con todos sus documentos valorados. */
export function cierreDelPar(docIds: string[], precios: PreciosTarifario): CierreTarifario {
  const priced: Extract<PrecioTarifa<TarifaAprobada>, { ok: true }>[] = [];
  for (const id of docIds) {
    const p = precios.get(id);
    if (!p?.ok) return { ok: false, reason: p ? p.reason : "documento sin tarifa" };
    priced.push(p);
  }
  return cierreTarifario(priced);
}
