import test from "node:test";
import assert from "node:assert/strict";

import {
  bandejaAction,
  planBandejaLote,
  priceFrSegments,
  withForcedDraft,
  BANDEJA_CONTRATO,
  type Segment,
} from "../../lib/agente-bandeja-math.ts";
import { computeBase } from "../../lib/pricing-engine/calculator.ts";

const seg = (o: Partial<Segment> = {}): Segment => ({
  fileName: "contrat.pdf",
  specificType: "contract",
  labelEs: "contrato",
  labelFr: "contrat",
  category: "legal",
  sourceLang: "fr",
  targetLang: "es",
  pages: 1,
  words: 400,
  hasTables: false,
  hasApostille: false,
  apostilleSeparatePage: false,
  confidence: 0.95,
  legible: true,
  risky: false,
  riskReasons: [],
  ...o,
});
const pdf = (fileName: string) => ({ fileName, mimeType: "application/pdf" });
const net = (segs: Segment[]) => {
  const fr = priceFrSegments(segs);
  assert.equal(fr.ok, true, fr.ok ? "" : fr.reason);
  return fr.ok ? fr : null!;
};

test("contrato FR suelto de 1 página → 30 €", () => {
  const fr = net([seg({ pages: 1, words: 1200 })]);
  assert.equal(fr.netEur, 30);
  assert.equal(fr.forceDraft, BANDEJA_CONTRATO);
});

test("contrato FR suelto de 2 páginas → 40 €", () => {
  assert.equal(net([seg({ pages: 2, words: 1500 })]).netEur, 40);
});

test("contrato FR de 5 páginas → motor FR por palabra existente", () => {
  const fr = net([seg({ pages: 5, words: 2000 })]);
  const engine = computeBase({ specificType: "contract", foreignLang: "fr", words: 2000, pages: 5, inbound: true, category: "legal" });
  assert.equal(engine.pagePricing, null);
  assert.equal(fr.netEur, Math.round(engine.basePrice * 100) / 100);
  assert.equal(fr.netEur, 160); // 2000 × 0,08
});

test("contrato FR de 5 páginas sin palabras → a mano", () => {
  assert.equal(priceFrSegments([seg({ pages: 5, words: 0 })]).ok, false);
});

test("contrato mezclado con otro documento en el mismo PDF → a mano", () => {
  const segs = [seg({ fileName: "todo.pdf" }), seg({ fileName: "todo.pdf", specificType: "birth_certificate", labelEs: "acta de nacimiento", category: "civil" })];
  const fr = priceFrSegments(segs);
  assert.equal(fr.ok, false);
  if (!fr.ok) assert.match(fr.reason, /mezclado/);
});

test("contrato en fotos sueltas (varios archivos con imagen) → a mano", () => {
  const files = [{ fileName: "p1.jpg", mimeType: "image/jpeg" }, { fileName: "p2.jpg", mimeType: "image/jpeg" }];
  const segs = files.map((f) => seg({ fileName: f.fileName }));
  assert.equal(planBandejaLote({ attachments: 2, files, segs }).kind, "manual");
});

test("presupuesto con contrato → borrador aunque el modo sea autoenvío", () => {
  const segs = [seg(), seg({ fileName: "acte.pdf", specificType: "birth_certificate", labelEs: "acta de nacimiento", category: "civil" })];
  const plan = planBandejaLote({ attachments: 2, files: segs.map((s) => pdf(s.fileName)), segs });
  assert.equal(plan.kind, "quote");
  if (plan.kind !== "quote") return;
  assert.equal(plan.forceDraft, BANDEJA_CONTRATO);
  assert.equal(net(segs).netEur, 60);
  const action = withForcedDraft(bandejaAction("on", { action: "send" }, { fr: true, learnedAutosend: true }), plan.forceDraft);
  assert.deepEqual(action, { action: "draft", reasons: [BANDEJA_CONTRATO] });
});

test("otros tipos FR sin cambio (30/35/55, poder y sentencia siguen sin tarifa)", () => {
  const other = (o: Partial<Segment>) => seg({ specificType: "employment_certificate", labelEs: "certificado", category: "laboral", ...o });
  assert.equal(net([other({ pages: 1, words: 200 })]).netEur, 30);
  assert.equal(net([other({ pages: 2, words: 500 })]).netEur, 35);
  assert.equal(net([other({ pages: 2, words: 1200 })]).netEur, 55);
  assert.equal(net([other({ pages: 1 })]).forceDraft, null);
  for (const t of ["power_of_attorney", "divorce_decree", "apostille"]) {
    assert.equal(priceFrSegments([seg({ specificType: t, category: "other" })]).ok, false, t);
  }
  const plan = planBandejaLote({ attachments: 1, files: [pdf("a.pdf")], segs: [other({ fileName: "a.pdf" })] });
  assert.deepEqual(plan, { kind: "quote", lane: "fr", groupRepeated: false, forceDraft: null });
});
