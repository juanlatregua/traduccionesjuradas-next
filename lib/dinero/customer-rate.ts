import type { Cents } from "./money.ts";
import type { FrPrice, FrRule } from "./tariff-fr.ts";

/** Agreed price of ONE customer for one tariff rule of a pair (net, per document, apostille included). */
export type CustomerRate = {
  sourceLang: string;
  targetLang: string;
  /** Rule of lib/dinero/tariff-fr.ts the standard tariff must have applied. */
  rule: FrRule | (string & {});
  /** true = only apostilled documents; false = only without; null = both. */
  apostille: boolean | null;
  /** Billable pages of the standard tariff; null = any page count of the rule. */
  pages: number | null;
  cents: Cents;
  note: string | null;
};

const lang = (s: string | null | undefined) => String(s || "").trim().toLowerCase();

/** The customer's rate for a document the standard tariff already priced, or null. Several apostilles stay on the standard tariff. */
export function customerRateFor(
  rates: readonly CustomerRate[] | null | undefined,
  doc: { sourceLang: string; targetLang: string; apostilles: number },
  standard: Extract<FrPrice, { kind: "priced" }>
): CustomerRate | null {
  if (!rates?.length || doc.apostilles > 1) return null;
  const matches = rates.filter(
    (r) =>
      lang(r.sourceLang) === lang(doc.sourceLang) &&
      lang(r.targetLang) === lang(doc.targetLang) &&
      r.rule === standard.rule &&
      (r.apostille === null || r.apostille === doc.apostilles > 0) &&
      (r.pages === null || r.pages === standard.pages) &&
      Number.isSafeInteger(r.cents) &&
      r.cents > 0
  );
  if (matches.length === 0) return null;
  // The most specific rule wins (pages and apostille fixed before «any»).
  const weight = (r: CustomerRate) => (r.pages === null ? 0 : 2) + (r.apostille === null ? 0 : 1);
  return [...matches].sort((a, b) => weight(b) - weight(a))[0];
}
