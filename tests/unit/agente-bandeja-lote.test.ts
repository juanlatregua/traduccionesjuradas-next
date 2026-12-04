import test from "node:test";
import assert from "node:assert/strict";

import {
  bandejaAction,
  groupFrLines,
  planBandejaLote,
  priceFrSegments,
  withForcedDraft,
  BANDEJA_LOTE_BORRADOR,
  BANDEJA_LOTE_FOTOS,
  type Segment,
} from "../../lib/agente-bandeja-math.ts";
import { noPresupuestable } from "../../lib/no-presupuestable.ts";

const seg = (o: Partial<Segment> = {}): Segment => ({
  fileName: "attestation.pdf",
  specificType: "employment_certificate",
  labelEs: "certificado de empresa",
  labelFr: "attestation employeur",
  category: "laboral",
  sourceLang: "fr",
  targetLang: "es",
  pages: 1,
  words: 200,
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

const julen = (o: Partial<Segment> = {}) => {
  const segs = [1, 2, 3, 4].map((n) => seg({ ...o, fileName: `a${n}.pdf`, names: ["julen"] }));
  segs.push(seg({ ...o, fileName: "b.pdf", specificType: "criminal_record", labelEs: "certificado de antecedentes penales", labelFr: null, names: ["julen"] }));
  return { segs, files: segs.map((s) => pdf(s.fileName)) };
};

test("lote FR: 5 adjuntos, 4 del mismo tipo → línea qty 4 + línea qty 1, siempre borrador", () => {
  const { segs, files } = julen();
  const plan = planBandejaLote({ attachments: 5, files, segs });
  assert.deepEqual(plan, { kind: "quote", lane: "fr", groupRepeated: true, forceDraft: BANDEJA_LOTE_BORRADOR });
  const fr = priceFrSegments(segs);
  assert.equal(fr.ok, true);
  if (!fr.ok) return;
  const lines = groupFrLines(fr.lines, segs);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].quantity, 4);
  assert.equal(lines[0].first, 0);
  assert.match(lines[0].description, /^Traducción jurada francés→español: Certificado de empresa \(4 documentos\) — 4 págs\.$/);
  assert.equal(lines[1].quantity, 1);
  assert.equal(lines[1].first, 4);
  const net = lines.reduce((a, l) => a + Math.round(l.unitPrice * 100) * l.quantity, 0) / 100;
  assert.equal(net, fr.netEur);
  const action = withForcedDraft(bandejaAction("on", { action: "send" }, { fr: true, learnedAutosend: false }), plan.kind === "quote" ? plan.forceDraft : null);
  assert.deepEqual(action, { action: "draft", reasons: [BANDEJA_LOTE_BORRADOR] });
});

test("lote FR: mismo tipo con distinto precio por página no se mezcla en una línea", () => {
  const segs = [seg({ fileName: "a.pdf" }), seg({ fileName: "b.pdf", pages: 2 })];
  const fr = priceFrSegments(segs);
  assert.equal(fr.ok, true);
  if (!fr.ok) return;
  const lines = groupFrLines(fr.lines, segs);
  assert.equal(lines.reduce((a, l) => a + Math.round(l.unitPrice * 100) * l.quantity, 0) / 100, fr.netEur);
});

test("lote no FR con repetidos: sigue a mano", () => {
  const { segs, files } = julen({ sourceLang: "pt" });
  const plan = planBandejaLote({ attachments: 5, files, segs });
  assert.equal(plan.kind, "manual");
  assert.match(plan.kind === "manual" ? plan.reason : "", /repetido/);
});

test("lote no FR con imágenes: sigue a mano (pueden ser páginas del mismo documento)", () => {
  const segs = [seg({ fileName: "a.jpg", sourceLang: "pt" }), seg({ fileName: "b.pdf", sourceLang: "pt", specificType: "criminal_record" })];
  const plan = planBandejaLote({ attachments: 2, files: [{ fileName: "a.jpg", mimeType: "image/jpeg" }, pdf("b.pdf")], segs });
  assert.equal(plan.kind, "manual");
});

test("caso Julen: 2 PDF + 3 JPG, 4 «contract» y 1 «other» → plan en borrador con fotos; «contract» sin tarifa por documento", () => {
  const files = [pdf("a.pdf"), pdf("b.pdf"), { fileName: "foto.jpg", mimeType: "image/jpeg" }, { fileName: "foto (2).jpg", mimeType: "image/jpeg" }, { fileName: "foto 3.jpg", mimeType: "image/jpeg" }];
  const segs = files.map((f, i) => seg({ fileName: f.fileName, specificType: i < 4 ? "contract" : "other", category: "laboral", pages: f.mimeType.startsWith("image/") ? 0 : 1, names: ["julen"] }));
  const plan = planBandejaLote({ attachments: 5, files, segs });
  assert.deepEqual(plan, { kind: "quote", lane: "fr", groupRepeated: true, forceDraft: BANDEJA_LOTE_FOTOS });
  const fr = priceFrSegments(segs);
  assert.match(fr.ok ? "" : fr.reason, /sin tarifa por documento/);
  const asCert = segs.map((s, i) => (i < 4 ? { ...s, specificType: "employment_certificate" } : s));
  const priced = priceFrSegments(asCert);
  assert.equal(priced.ok, true);
  if (!priced.ok) return;
  assert.deepEqual(groupFrLines(priced.lines, asCert).map((l) => l.quantity), [4, 1]);
  assert.equal(priced.netEur, 150);
});

test("lo que ya salía antes no cambia: 2 documentos distintos, sin forzar borrador", () => {
  const segs = [seg({ fileName: "a.pdf" }), seg({ fileName: "b.pdf", specificType: "criminal_record" })];
  const plan = planBandejaLote({ attachments: 2, files: segs.map((s) => pdf(s.fileName)), segs });
  assert.deepEqual(plan, { kind: "quote", lane: "fr", groupRepeated: false, forceDraft: null });
  assert.deepEqual(withForcedDraft(bandejaAction("on", { action: "send" }, { fr: true, learnedAutosend: false }), null), { action: "send" });
});

test("más de 4 adjuntos (antes de deduplicar) sin repetidos: sale, pero en borrador", () => {
  const segs = [seg({ fileName: "a.pdf" }), seg({ fileName: "b.pdf", specificType: "criminal_record" })];
  const plan = planBandejaLote({ attachments: 5, files: segs.map((s) => pdf(s.fileName)), segs });
  assert.equal(plan.kind === "quote" && plan.forceDraft, BANDEJA_LOTE_BORRADOR);
});

test("más de 10 documentos: a mano", () => {
  const segs = Array.from({ length: 11 }, (_, i) => seg({ fileName: `${i}.pdf` }));
  assert.equal(planBandejaLote({ attachments: 11, files: segs.map((s) => pdf(s.fileName)), segs }).kind, "manual");
});

test("no presupuestable: filas sin analizar → «sin leer aún»", () => {
  assert.equal(noPresupuestable({ sourceLanguage: null, targetLanguage: null, analyzed: false })?.falta, "sin leer aún");
  assert.match(String(noPresupuestable({ sourceLanguage: "fr", targetLanguage: "unknown", analyzed: true })?.falta), /par sin determinar/);
});
