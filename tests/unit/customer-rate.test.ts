import test from "node:test";
import assert from "node:assert/strict";
import { buildLines, quotePayload } from "../../lib/lectura-constructor/lines.ts";
import { customerRateFor, type CustomerRate } from "../../lib/dinero/customer-rate.ts";
import { priceFrToEs } from "../../lib/dinero/tariff-fr.ts";
import { planPorPar, type Lectura } from "../../lib/caso/presupuestar.ts";
import type { FileRow, LoteRow } from "../../lib/lectura-constructor/store.ts";
import type { WorkingDocument } from "../../lib/lectura-constructor/documents.ts";
import { working } from "./lectura-constructor/fakes.ts";

// El primer caso: 25 € + IVA por documento fr>es apostillado de 1 página (estándar 30 + 5 = 35 €).
const PACTADO: CustomerRate = { sourceLang: "fr", targetLang: "es", rule: "perDocument", apostille: true, pages: 1, cents: 2500, note: "pactado" };
const apostilla = { parts: [], onDocumentPage: true, number: null, matchedBy: "on_document_page" } as never;
const files: FileRow[] = [1, 2, 3].map((i) => ({ position: i, name: `${i}.pdf`, url: `https://x.public.blob.vercel-storage.com/${i}`, sha256: null, pageCount: 1, state: "ok", reasonEs: null }));
const acta = (id: string, f: number, over: Partial<WorkingDocument> = {}, extra: Record<string, unknown> = {}) =>
  working(id, [[f, 1]], { type: "birth_certificate", typeLabelEs: "Acta de nacimiento", sourceLang: "fr", apostille: apostilla, ...extra } as never, over);
const precios = (docs: WorkingDocument[], customerRates?: CustomerRate[]) =>
  buildLines(docs.map((d, i) => ({ ...d, position: i })), files, "es", { customerRates }).lines.map((l) => [l.unitPriceCents, l.priceSource, l.tariffCents]);

test("precio pactado: solo para el cliente que lo tiene; el cliente normal paga la tarifa estándar", () => {
  assert.deepEqual(precios([acta("D1", 1)], [PACTADO]), [[2500, "customer_rate", 3500]]);
  assert.deepEqual(precios([acta("D1", 1)], []), [[3500, "fr_tariff", 3500]]);
  assert.deepEqual(precios([acta("D1", 1)]), [[3500, "fr_tariff", 3500]]);
});

test("precio pactado: solo la regla, el par, las páginas y la apostilla pactados; el precio a mano manda", () => {
  const sinApostilla = acta("D2", 2, {}, { apostille: null });
  const dosPaginas = working("D3", [[3, 1], [3, 2]], { type: "birth_certificate", typeLabelEs: "Acta", sourceLang: "fr", apostille: apostilla } as never);
  const aMano = acta("D4", 1, { manualPriceCents: 4200 });
  assert.deepEqual(precios([acta("D1", 1), sinApostilla, dosPaginas, aMano], [PACTADO]), [
    [2500, "customer_rate", 3500],
    [3000, "fr_tariff", 3000],
    [4500, "fr_tariff", 4500],
    [4200, "manual", 3500],
  ]);
  const std = priceFrToEs({ docType: "birth_certificate", pages: 1, apostille: true });
  assert.ok(std.kind === "priced");
  assert.equal(customerRateFor([{ ...PACTADO, sourceLang: "en" }], { sourceLang: "fr", targetLang: "es", apostilles: 1 }, std), null, "otro par");
  assert.equal(customerRateFor([{ ...PACTADO, rule: "perPage" }], { sourceLang: "fr", targetLang: "es", apostilles: 1 }, std), null, "otra regla");
  assert.equal(customerRateFor([PACTADO], { sourceLang: "fr", targetLang: "es", apostilles: 2 }, std), null, "varias apostillas: tarifa estándar");
  assert.equal(customerRateFor([{ ...PACTADO, pages: null, apostille: null, cents: 2800 }, PACTADO], { sourceLang: "fr", targetLang: "es", apostilles: 1 }, std)?.cents, 2500, "gana la regla más específica");
});

test("precio pactado: nunca por debajo del coste ni del freno de margen (se queda la tarifa estándar y avisa)", () => {
  const conCoste = acta("D1", 1, { manualCostCents: 2400 });
  const r = buildLines([conCoste], files, "es", { customerRates: [PACTADO] });
  assert.deepEqual(r.lines.map((l) => [l.unitPriceCents, l.priceSource]), [[3500, "fr_tariff"]]);
  assert.ok(r.warnings.some((w) => /precio pactado.*por debajo/.test(w.detail)));
  const bajoCoste = buildLines([acta("D1", 1, { manualCostCents: 3000 })], files, "es", { customerRates: [PACTADO] });
  assert.ok(bajoCoste.lines.every((l) => l.priceSource !== "customer_rate"));
  // Trabajo propio (coste 0): el pactado pasa.
  assert.equal(buildLines([acta("D1", 1)], files, "es", { customerRates: [PACTADO] }).blockers.length, 0);
});

test("precio pactado en el plan del caso: viaja en el payload con su fuente; fuera de fr>es no se aplica", () => {
  const lote = { id: "L1", targetLang: "es", status: "ok", reasons: [] } as unknown as LoteRow;
  const l: Lectura = { lote, files, documents: [{ ...acta("D1", 1), position: 0 }] };
  const [plan] = planPorPar(l, new Map(), [], { customerRates: [PACTADO] });
  assert.equal(plan.payload!.lines[0].unitPrice, "25.00");
  assert.equal(plan.payload!.lines[0].priceSource, "customer_rate");
  const [normal] = planPorPar(l, new Map(), []);
  assert.equal(normal.payload!.lines[0].unitPrice, "35.00");
  assert.equal(quotePayload(buildLines(l.documents, files, "es"))!.lines[0].priceSource, "fr_tariff");
  const en: Lectura = { lote, files, documents: [{ ...acta("D1", 1, {}, { sourceLang: "en" }), position: 0 }] };
  const [planEn] = planPorPar(en, new Map(), [], { customerRates: [{ ...PACTADO, sourceLang: "en" }] });
  assert.equal(planEn.payload, null, "sin tarifa aprendida sigue a mano: el pactado solo actúa sobre la tarifa FR");
});
