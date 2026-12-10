import test from "node:test";
import assert from "node:assert/strict";
import { frPayslipPackSplit, isFrPackPayslip, priceFrToEs } from "../../lib/dinero/tariff-fr.ts";
import { buildLines } from "../../lib/lectura-constructor/lines.ts";
import { groupFrLines, priceFrSegments, type Segment } from "../../lib/agente-bandeja-math.ts";
import { working } from "./lectura-constructor/fakes.ts";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

test("frPayslipPackSplit: packs of 6, min(80 €, k × 30 €), remainder to the first", () => {
  const cases: [number, number, number[]?][] = [
    [0, 0], [1, 3000, [3000]], [2, 6000, [3000, 3000]], [3, 8000, [2667, 2667, 2666]], [6, 8000, [1334, 1334, 1333, 1333, 1333, 1333]],
    [7, 11000], [9, 16000], [12, 16000],
  ];
  for (const [n, total, exact] of cases) {
    const split = frPayslipPackSplit(n);
    assert.equal(split.length, n);
    assert.equal(sum(split), total, `n=${n}`);
    if (exact) assert.deepEqual(split, exact);
  }
  assert.deepEqual(frPayslipPackSplit(7).slice(6), [3000]);
});

test("isFrPackPayslip: only 1-page payslips without apostille or regularization", () => {
  assert.equal(isFrPackPayslip({ docType: "payslip", pages: 1, apostille: false }), true);
  assert.equal(isFrPackPayslip({ docType: "payslip", pages: 2, apostille: false }), false);
  assert.equal(isFrPackPayslip({ docType: "payslip", pages: 1, apostille: true }), false);
  assert.equal(isFrPackPayslip({ docType: "payslip", pages: 1, apostille: false, regularization: true }), false);
  assert.equal(isFrPackPayslip({ docType: "birth_certificate", pages: 1, apostille: false }), false);
});

test("priceFrToEs: payslip with pack fields", () => {
  const base = { docType: "payslip", pages: 1, apostille: false };
  const p = priceFrToEs({ ...base, payslipsInQuote: 6, payslipIndex: 0 });
  assert.equal(p.kind === "priced" && p.cents, 1334);
  assert.equal(p.kind === "priced" && p.rule, "perDocument");
  assert.equal(p.kind === "priced" && p.why[0], "Paquete de 6 nóminas de 1 hoja: 80,00 € (13,34 € esta)");
  const total = [0, 1, 2, 3, 4, 5].map((i) => { const x = priceFrToEs({ ...base, payslipsInQuote: 6, payslipIndex: i }); return x.kind === "priced" ? x.cents : 0; });
  assert.equal(sum(total), 8000);
  const two = priceFrToEs({ ...base, payslipsInQuote: 2, payslipIndex: 1 });
  assert.equal(two.kind === "priced" && two.cents, 3000);
  const alone = priceFrToEs(base);
  assert.equal(alone.kind === "priced" && alone.cents, 3000);
  const apo = priceFrToEs({ ...base, apostille: true, payslipsInQuote: 6, payslipIndex: 0 });
  assert.equal(apo.kind === "priced" && apo.cents, 3500);
});

test("buildLines: 6 payslips + 1 birth certificate = 80 + 30", () => {
  const docs = [0, 1, 2, 3, 4, 5].map((i) => working(`P${i}`, [[1, 1]], { type: "payslip", category: "labor" }, { position: i + 1 }));
  docs.push(working("B", [[1, 1]], {}, { position: 7 }));
  const r = buildLines(docs, [], "es");
  assert.equal(r.blockers.length, 0);
  const pay = r.lines.filter((l) => l.docKind === "payslip");
  assert.equal(pay.length, 6);
  assert.equal(sum(pay.map((l) => l.unitPriceCents)), 8000);
  const other = r.lines.find((l) => l.docKind !== "payslip")!;
  assert.equal(other.unitPriceCents, 3000);
  assert.equal(r.totals?.subtotal, 11000);
});

const seg = (n: number): Segment => ({
  fileName: `n${n}.pdf`, specificType: "payslip", labelEs: "nómina", labelFr: "bulletin de salaire", category: "laboral",
  sourceLang: "fr", targetLang: "es", pages: 1, words: 200, hasTables: false, hasApostille: false, apostilleSeparatePage: false,
  confidence: 0.95, legible: true, risky: false, riskReasons: [],
});

test("priceFrSegments + groupFrLines: 6 payslips collapse into one 80 € line", () => {
  const segs = [1, 2, 3, 4, 5, 6].map(seg);
  const fr = priceFrSegments(segs);
  assert.equal(fr.ok, true);
  if (!fr.ok) return;
  assert.equal(fr.netEur, 80);
  const lines = groupFrLines(fr.lines, segs);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].quantity, 1);
  assert.equal(lines[0].unitPrice, 80);
  assert.equal(lines[0].label, "Nómina (×6)");
  assert.equal(lines[0].labelFr, "Bulletin de salaire (×6)");
  assert.equal(lines[0].pages, 6);
  assert.equal(lines[0].description, "Traducción jurada francés→español: nóminas (6 documentos, paquete de hasta 6 por 80 €) — 6 págs.");
});

test("priceFrSegments: 2 payslips stay 30 + 30, grouped as before", () => {
  const segs = [seg(1), seg(2)];
  const fr = priceFrSegments(segs);
  assert.equal(fr.ok && fr.netEur, 60);
});
