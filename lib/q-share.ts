// Tarjeta al compartir /q/<token> por WhatsApp/SMS: número, total, par y plazo; nunca nombre ni documentos
// (la ve cualquiera con el enlace). Puro.

export type QuoteShareRow = {
  quoteNumber: string;
  status: string;
  pdfLang?: string | null;
  tokenExpiresAt?: Date | null;
  total?: number | null;
  balanceAmount?: number | null;
  vatRate?: number | null;
  deletedAt?: Date | null;
  supersededAt?: Date | null;
  sourceLang?: string | null;
  targetLang?: string | null;
  deliveryTerm?: string | null;
};

// Solo un presupuesto vivo y pendiente de pago enseña su importe.
const SHAREABLE_STATUSES = new Set(["SENT", "OPENED"]);

export type QuoteShare = { quoteNumber: string; amount: string; vatIncluded: boolean; lang: "es" | "fr" | "en"; pair: string | null; delivery: string | null };

const COPY = {
  es: { title: (n: string, a: string) => `Su presupuesto ${n} · ${a}`, description: "Pague en un minuto con tarjeta o Bizum", tag: "PRESUPUESTO", doc: "Presupuesto", vat: "IVA incluido", total: "Total", delivery: "Entrega", signer: "Firma un traductor jurado nombrado por el MAEC" },
  fr: { title: (n: string, a: string) => `Votre devis ${n} · ${a}`, description: "Payez en une minute par carte ou Bizum", tag: "DEVIS", doc: "Devis", vat: "TVA incluse", total: "Total", delivery: "Livraison", signer: "Signée par un traducteur juré nommé par le MAEC" },
  en: { title: (n: string, a: string) => `Your quote ${n} · ${a}`, description: "Pay in a minute by card or Bizum", tag: "QUOTE", doc: "Quote", vat: "VAT included", total: "Total", delivery: "Delivery", signer: "Signed by a sworn translator appointed by the MAEC" },
} as const;

export const GENERIC_SHARE = {
  title: "Traducciones Juradas",
  description: "Traducción jurada oficial · Málaga",
};

export function formatEur(eur: number): string {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(eur);
}

// null → imagen y textos genéricos de marca (token inválido, caducado, pagado, borrado, sustituido o sin precio).
export function quoteShare(row: QuoteShareRow | null, now: Date = new Date()): QuoteShare | null {
  if (!row) return null;
  if (!SHAREABLE_STATUSES.has(row.status) || row.deletedAt || row.supersededAt) return null;
  if (row.tokenExpiresAt && row.tokenExpiresAt < now) return null;
  const full = Number(row.total ?? 0) + Number(row.balanceAmount ?? 0);
  if (!(full > 0)) return null;
  const l = String(row.pdfLang || "").slice(0, 2).toLowerCase();
  const lang = l === "fr" || l === "en" ? l : "es";
  // El plazo es texto libre en español: solo en presupuestos en español y si es corto.
  const term = String(row.deliveryTerm || "").trim();
  const delivery = lang === "es" && term && term.length <= 40 ? term.replace(/^entrega\s+/i, "") : null;
  return { quoteNumber: row.quoteNumber, amount: formatEur(full), vatIncluded: Number(row.vatRate ?? 0) > 0, lang, pair: pairName(row.sourceLang, row.targetLang, lang), delivery };
}

// «Francés → Español» en el idioma del presupuesto; null si el par no es de dos códigos claros.
function pairName(src: string | null | undefined, tgt: string | null | undefined, lang: string): string | null {
  const ok = (c: string | null | undefined): c is string => !!c && /^[a-z]{2,3}$/i.test(c);
  if (!ok(src) || !ok(tgt) || src.toLowerCase() === tgt.toLowerCase()) return null;
  try {
    const dn = new Intl.DisplayNames([lang], { type: "language" });
    const cap = (c: string) => {
      const n = dn.of(c.toLowerCase()) || c;
      return n.charAt(0).toUpperCase() + n.slice(1);
    };
    return `${cap(src)} → ${cap(tgt)}`;
  } catch {
    return null;
  }
}

export function quoteShareText(s: QuoteShare | null) {
  if (!s) return { ...GENERIC_SHARE, tag: null as string | null, amountNote: null as string | null, line: "Traducción jurada oficial" as string | null, footer: null as string | null };
  const c = COPY[s.lang];
  const detail = [s.pair, s.delivery ? `${c.delivery}: ${s.delivery}` : null].filter(Boolean).join(" · ");
  return {
    title: c.title(s.quoteNumber, s.amount),
    description: c.description,
    tag: c.tag as string | null,
    amountNote: (s.vatIncluded ? c.vat : c.total) as string | null,
    line: (detail || `${c.doc} ${s.quoteNumber}`) as string | null,
    footer: detail ? `${c.doc} ${s.quoteNumber} · ${c.signer}` : (c.signer as string | null),
  };
}
