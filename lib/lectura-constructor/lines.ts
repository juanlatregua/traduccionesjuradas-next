import { euroStringFromCents, type Cents } from "../dinero/money.ts";
import { VAT_GENERAL_21, vatFields } from "../dinero/vat.ts";
import { quoteTotals, type QuoteTotals } from "../dinero/totals.ts";
import { OWN_WORK, UNKNOWN_COST, costFromStoredBase, type SupplierCost } from "../dinero/supplier.ts";
import { canIssue } from "../dinero/margin.ts";
import { minSaleCents } from "../dinero/suggest.ts";
import { formatEuros } from "../dinero/format.ts";
import { isFrPackPayslip, priceFrToEs, type FrPrice } from "../dinero/tariff-fr.ts";
import { customerRateFor, type CustomerRate } from "../dinero/customer-rate.ts";
import { apostilleCount, isTwoSided, labelOf, type WorkingDocument } from "./documents.ts";

export type LectureFile = { position: number | null; url: string | null; pageCount: number | null; name: string };

export type DraftLine = {
  documentId: string;
  description: string;
  unitPriceCents: Cents;
  priceSource: "fr_tariff" | "learned_rate" | "customer_rate" | "manual";
  /** Motivos por los que una persona tiene que verificar esta línea antes de que salga sola (partición dudosa…). Vacío = sin marca. */
  verify: string[];
  tariffCents: Cents | null;
  tariffWhy: string[];
  cost: SupplierCost;
  sourceFileUrl: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  docKind: string;
};

export type LineIssue = { documentId: string | null; label: string; detail: string };

export type LinesResult = {
  sourceLang: string | null;
  targetLang: string;
  lines: DraftLine[];
  blockers: LineIssue[];
  warnings: LineIssue[];
  totals: QuoteTotals | null;
};

const lang = (s: string | null | undefined) => (s || "").trim().toLowerCase();
const isFrEs = (source: string, target: string) => lang(source) === "fr" && lang(target) === "es";

function fileRange(doc: WorkingDocument, files: readonly LectureFile[]) {
  const body = [...doc.parts, ...doc.annexes.flatMap((a) => a.parts)];
  const indices = new Set(body.map((p) => p.fileIndex));
  const first = files.find((f) => f.position === body[0]?.fileIndex) ?? null;
  if (!first?.url) return { sourceFileUrl: null, pageStart: null, pageEnd: null };
  if (indices.size !== 1 || !/\.pdf$/i.test(first.name)) return { sourceFileUrl: first.url, pageStart: null, pageEnd: null };
  const pages = body.map((p) => p.page);
  return { sourceFileUrl: first.url, pageStart: Math.min(...pages), pageEnd: Math.max(...pages) };
}

export function tariffFor(doc: WorkingDocument, targetLang: string, bankStatementsInQuote: number, regularization = false, contractBand = false, payslip?: { inQuote: number; index: number }): FrPrice | null {
  if (!isFrEs(doc.sourceLang, targetLang)) return null;
  try {
    return priceFrToEs({
      docType: doc.type,
      category: doc.category,
      pages: doc.pageCount,
      words: doc.words,
      apostille: doc.apostille !== null,
      ...(doc.apostille ? { apostilles: apostilleCount(doc.apostille) } : {}),
      apostilleOnSeparatePage: false,
      twoSided: isTwoSided(doc),
      bankStatementsInQuote,
      // Campaña después del tipo: una apostilla suelta no es un documento de campaña (como apostille_only en la puerta vieja).
      regularization: regularization && String(doc.type).trim().toLowerCase() !== "apostille",
      contractBand,
      ...(payslip ? { payslipsInQuote: payslip.inQuote, payslipIndex: payslip.index } : {}),
    });
  } catch (err) {
    if (err instanceof RangeError) return { kind: "noTariff", reason: err.message };
    throw err;
  }
}

/** Precio de un documento no fr>es fuera de lib/dinero (tarifario aprendido): venta y coste del jurado, o por qué va a mano. */
export type LearnedPrice = { kind: "priced"; cents: Cents; costCents: Cents; why: string[] } | { kind: "noTariff"; reason: string };

export const REGULARIZATION_LABEL = " (regularización 2026)";

/** Included documents → quote lines. Amounts only from lib/dinero; a person confirms every line before it exists. */
export function buildLines(documents: readonly WorkingDocument[], files: readonly LectureFile[], targetLang: string, opts: { regularization?: boolean; contractBand?: boolean; learned?: (doc: WorkingDocument) => LearnedPrice; customerRates?: readonly CustomerRate[] } = {}): LinesResult {
  const included = documents.filter((d) => d.included).sort((a, b) => a.position - b.position);
  const blockers: LineIssue[] = [];
  const warnings: LineIssue[] = [];
  const lines: DraftLine[] = [];
  const target = lang(targetLang);
  if (!/^[a-z]{2,3}$/.test(target)) blockers.push({ documentId: null, label: "Idioma de destino", detail: "falta el idioma de destino" });
  const sources = new Set(included.map((d) => lang(d.sourceLang)));
  const sourceLang = sources.size === 1 ? [...sources][0] : null;
  if (included.length === 0) blockers.push({ documentId: null, label: "Lote", detail: "no hay ningún documento incluido" });
  if (sources.size > 1) blockers.push({ documentId: null, label: "Idiomas de origen", detail: `${[...sources].join(", ")}: un presupuesto por par` });
  if (sourceLang && !/^[a-z]{2,3}$/.test(sourceLang)) blockers.push({ documentId: null, label: "Idioma de origen", detail: `«${sourceLang}» no es un idioma: corrige el tipo o sepáralo` });
  const bank = included.filter((d) => d.type === "bank_statement" && isFrEs(d.sourceLang, target)).length;

  const packPayslips = included.filter((d) => d.manualPriceCents === null && isFrEs(d.sourceLang, target) && isFrPackPayslip({ docType: String(d.type), pages: d.pageCount, apostille: d.apostille !== null, regularization: opts.regularization === true }));
  for (const d of included) {
    const label = labelOf(d);
    const packIndex = packPayslips.indexOf(d);
    const learned = d.manualPriceCents === null && opts.learned && !isFrEs(d.sourceLang, target) ? opts.learned(d) : null;
    const tariff = learned ?? tariffFor(d, target, bank, opts.regularization === true, opts.contractBand === true, packIndex >= 0 ? { inQuote: packPayslips.length, index: packIndex } : undefined);
    const tariffCents = tariff?.kind === "priced" ? tariff.cents : null;
    const tariffWhy = tariff?.kind === "priced" ? tariff.why : tariff ? [tariff.reason] : [];
    const ownCost = (): SupplierCost => (isFrEs(d.sourceLang, target) && d.manualCostCents === null ? OWN_WORK : d.manualCostCents === null ? UNKNOWN_COST : costFromStoredBase(d.manualCostCents));
    // Precio pactado del cliente: por encima de la tarifa estándar solo si esa tarifa lo valoró y nunca bajo coste ni bajo el freno de margen.
    const agreed = d.manualPriceCents === null && !learned && tariff?.kind === "priced" && "rule" in tariff
      ? customerRateFor(opts.customerRates, { sourceLang: d.sourceLang, targetLang: target, apostilles: d.apostille ? apostilleCount(d.apostille) : 0 }, tariff)
      : null;
    const agreedOk = agreed !== null && canIssue(agreed.cents, ownCost()).ok;
    if (agreed && !agreedOk) warnings.push({ documentId: d.id, label, detail: `precio pactado del cliente (${formatEuros(agreed.cents)}) por debajo del coste o del margen: se deja la tarifa estándar` });
    if (agreed && agreedOk) tariffWhy.push(`precio pactado del cliente: ${formatEuros(agreed.cents)}${agreed.note ? ` (${agreed.note})` : ""}`);
    const unit = d.manualPriceCents ?? (agreed && agreedOk ? agreed.cents : tariffCents);
    if (unit === null) {
      blockers.push({ documentId: d.id, label, detail: learned ? `sin tarifa aprendida (${tariffWhy[0]}): a mano` : tariff ? `sin tarifa francesa (${tariffWhy[0]}): pon el precio a mano` : "sin tarifa automática: pon el precio a mano" });
      continue;
    }
    if (unit <= 0) {
      blockers.push({ documentId: d.id, label, detail: "precio 0: no se presupuesta gratis" });
      continue;
    }
    const cost = learned?.kind === "priced" ? costFromStoredBase(learned.costCents) : ownCost();
    if (learned?.kind === "priced" && unit < minSaleCents(learned.costCents)) {
      blockers.push({ documentId: d.id, label, detail: `venta ${formatEuros(unit)} por debajo del 25 % sobre la venta (coste ${formatEuros(learned.costCents)}, mínimo ${formatEuros(minSaleCents(learned.costCents))}): a mano` });
      continue;
    }
    const check = canIssue(unit, cost);
    if (!check.ok) {
      if (check.margin.class === "unknown") warnings.push({ documentId: d.id, label, detail: `${check.reason}: el freno de margen lo parará al enviar` });
      else blockers.push({ documentId: d.id, label, detail: check.reason });
    }
    lines.push({
      documentId: d.id,
      description: tariff?.kind === "priced" && "rule" in tariff && tariff.rule === "regularization" && d.manualPriceCents === null ? `${label}${REGULARIZATION_LABEL}` : label,
      unitPriceCents: unit,
      priceSource: d.manualPriceCents !== null ? "manual" : learned ? "learned_rate" : agreed && agreedOk ? "customer_rate" : "fr_tariff",
      verify: [],
      tariffCents,
      tariffWhy,
      cost,
      ...fileRange(d, files),
      docKind: String(d.type),
    });
  }
  for (const d of documents) {
    if (!d.included) warnings.push({ documentId: d.id, label: labelOf(d), detail: `no incluido: ${d.excludedReason ?? "sin motivo"}` });
  }
  const totalsResult = lines.length
    ? quoteTotals({ lines: lines.map((l) => ({ quantity: 1, unitPriceCents: l.unitPriceCents })), discount: { kind: "none" }, shippingCents: 0, regime: VAT_GENERAL_21 })
    : null;
  return { sourceLang, targetLang: target, lines, blockers, warnings, totals: totalsResult?.ok ? totalsResult.totals : null };
}

export type QuoteLinePayload = {
  description: string;
  quantity: number;
  unitPrice: string;
  supplierUnitCost?: string;
  sourceFileUrl?: string;
  pageStart?: number;
  pageEnd?: number;
  docKind: string;
  /** De dónde salió el precio propuesto: base del aprendizaje (propuesto vs enviado). */
  priceSource?: DraftLine["priceSource"];
  /** Motivos de verificación de la línea; ausente = sin marca. */
  verify?: string[];
};

export type QuotePayload = {
  sourceLang: string;
  targetLang: string;
  deliveryType: "DIGITAL_PDF";
  vatRate: number;
  lines: QuoteLinePayload[];
};

/** What POST /api/quotes receives, euros as exact decimal strings. Only when there are no blockers. */
export function quotePayload(result: LinesResult): QuotePayload | null {
  if (result.blockers.length > 0 || !result.sourceLang || result.lines.length === 0) return null;
  return {
    sourceLang: result.sourceLang,
    targetLang: result.targetLang,
    deliveryType: "DIGITAL_PDF",
    vatRate: vatFields(VAT_GENERAL_21).vatRate,
    lines: result.lines.map((l) => ({
      description: l.description,
      quantity: 1,
      unitPrice: euroStringFromCents(l.unitPriceCents),
      ...(l.cost.known && !l.cost.ownWork ? { supplierUnitCost: euroStringFromCents(l.cost.baseCents) } : {}),
      ...(l.sourceFileUrl ? { sourceFileUrl: l.sourceFileUrl } : {}),
      ...(l.pageStart !== null ? { pageStart: l.pageStart } : {}),
      ...(l.pageEnd !== null ? { pageEnd: l.pageEnd } : {}),
      docKind: l.docKind,
      priceSource: l.priceSource,
      ...(l.verify.length ? { verify: l.verify } : {}),
    })),
  };
}

/** Marca las líneas con las dudas de su documento (documentId) y con las del par entero (documentId null). Nunca quita líneas. */
export function markLines(result: LinesResult, issues: readonly LineIssue[]): LinesResult {
  if (issues.length === 0) return result;
  const of = (documentId: string) => issues.filter((i) => i.documentId === null || i.documentId === documentId).map((i) => i.detail);
  return { ...result, lines: result.lines.map((l) => ({ ...l, verify: [...new Set([...l.verify, ...of(l.documentId)])] })) };
}

export type LinesView = {
  sourceLang: string | null;
  targetLang: string;
  lines: (Omit<DraftLine, "cost"> & { price: string; tariff: string | null; cost: string | null; ownWork: boolean })[];
  blockers: LineIssue[];
  warnings: LineIssue[];
  totals: { subtotal: string; vat: string; total: string } | null;
};

export function linesView(result: LinesResult): LinesView {
  return {
    sourceLang: result.sourceLang,
    targetLang: result.targetLang,
    lines: result.lines.map((l) => ({
      ...l,
      price: formatEuros(l.unitPriceCents),
      tariff: l.tariffCents === null ? null : formatEuros(l.tariffCents),
      cost: l.cost.known ? formatEuros(l.cost.baseCents) : null,
      ownWork: l.cost.known && l.cost.ownWork,
    })),
    blockers: result.blockers,
    warnings: result.warnings,
    totals: result.totals ? { subtotal: formatEuros(result.totals.subtotal), vat: formatEuros(result.totals.vat), total: formatEuros(result.totals.total) } : null,
  };
}
