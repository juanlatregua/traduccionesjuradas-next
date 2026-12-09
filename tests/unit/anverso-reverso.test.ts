import test from "node:test";
import assert from "node:assert/strict";
import { FR_APOSTILLE_EXTRA_CENTS, FR_DOC_2_PAGES_CENTS, FR_DOC_TWO_SIDED_CENTS, FR_PAGE_CENTS, priceFrToEs } from "../../lib/dinero/tariff-fr.ts";
import { fromWire, toWire, READING_JSON_SCHEMA } from "../../lib/lectura/schema.ts";
import { PROMPT_VERSION, READING_SYSTEM_PROMPT } from "../../lib/lectura/prompt.ts";
import { applyEdit, isTwoSided, workingFromReading, type WorkingDocument } from "../../lib/lectura-constructor/documents.ts";
import { buildLines } from "../../lib/lectura-constructor/lines.ts";
import { claveDeDocumento, type PreciosTarifario } from "../../lib/caso/tarifario.ts";
import { dudasDeParticion, planPorPar, porVerificar, VERIFICAR_DOS_CARAS, type Lectura } from "../../lib/caso/presupuestar.ts";
import type { FileRow, LoteRow } from "../../lib/lectura-constructor/store.ts";
import { ap, doc, reading as modelReading } from "./lectura/fixtures.ts";
import { newId, working } from "./lectura-constructor/fakes.ts";

// Regla de Juan (7-dic-2026): anverso y reverso de la misma hoja = 1 documento, 35 € + IVA. No es un documento de 2 páginas (40 €).

const fr = (o: Partial<Parameters<typeof priceFrToEs>[0]>) => priceFrToEs({ docType: "degree", category: "academic", pages: 1, words: 200, apostille: false, ...o });
const cents = (p: ReturnType<typeof priceFrToEs>) => (p.kind === "priced" ? p.cents : null);

test("tarifa FR: 1 cara 30 €, 2 caras 35 €, 2 páginas 40 €", () => {
  assert.equal(cents(fr({ pages: 1 })), FR_PAGE_CENTS);
  assert.equal(cents(fr({ pages: 2, twoSided: true })), 3500);
  assert.equal(FR_DOC_TWO_SIDED_CENTS, 3500);
  assert.equal(cents(fr({ pages: 2 })), FR_DOC_2_PAGES_CENTS);
  assert.equal(cents(fr({ pages: 2, twoSided: false })), 4000);
});

test("tarifa FR: 2 caras con apostilla suma el suplemento; 1 página marcada «2 caras» sigue en 30 €; 3 páginas no son 2 caras", () => {
  assert.equal(cents(fr({ pages: 2, twoSided: true, apostille: true })), 3500 + FR_APOSTILLE_EXTRA_CENTS);
  assert.equal(cents(fr({ pages: 1, twoSided: true })), 3000);
  assert.equal(cents(fr({ pages: 3, twoSided: true })), 9000);
  // La hoja de la apostilla descontada deja 1 cara: no hay 2 caras que cobrar.
  assert.equal(cents(fr({ pages: 2, twoSided: true, apostille: true, apostilleOnSeparatePage: true })), 3000 + FR_APOSTILLE_EXTRA_CENTS);
});

test("tarifa FR: las reglas que no son la banda por documento no cambian con 2 caras", () => {
  assert.equal(cents(fr({ pages: 2, twoSided: true, words: 1200 })), 5500, "más de 900 palabras: banda larga");
  assert.equal(cents(fr({ pages: 2, twoSided: true, regularization: true })), 3000);
  assert.equal(cents(fr({ docType: "contract", category: "legal", pages: 2, twoSided: true, contractBand: true })), 4000);
  assert.equal(cents(fr({ docType: "company_registration", category: "legal", pages: 2, twoSided: true })), 4000);
});

test("contrato de la lectura: twoSided viaja por el cable y una lectura antigua sin el campo es false", () => {
  const r = modelReading([doc("D1", [[1, 1], [2, 1]], { twoSided: true }), doc("D2", [[3, 1]])]);
  const back = fromWire(toWire(r));
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.reading.documents.map((d) => d.twoSided), [true, false]);
  const viejo = toWire(r);
  for (const d of viejo.documents) delete (d as { twoSided?: boolean }).twoSided;
  assert.deepEqual(fromWire(viejo).reading.documents.map((d) => d.twoSided), [false, false]);
  const docSchema = (READING_JSON_SCHEMA as any).properties.documents.items;
  assert.ok(docSchema.required.includes("twoSided"));
  assert.equal(PROMPT_VERSION, "lectura-12");
  assert.match(READING_SYSTEM_PROMPT, /## Anverso y reverso/);
  assert.match(READING_SYSTEM_PROMPT, /nunca lo partas en dos por la duda/);
});

const like = (d: ReturnType<typeof doc>) => ({ ...d, pageCount: d.parts.length, words: 200, wordsBasis: "exact" as const });

test("agrupación: 2 fotos = anverso y reverso → 1 documento de 2 caras; solo con 2 páginas de cuerpo y sin anexos", () => {
  const [w] = workingFromReading([like(doc("D1", [[1, 1], [2, 1]], { type: "degree", twoSided: true }))], [], newId);
  assert.equal(isTwoSided(w), true);
  assert.equal(w.pageCount, 2);
  const [una] = workingFromReading([like(doc("D1", [[1, 1]], { twoSided: true }))], [], newId);
  assert.equal(isTwoSided(una), false);
  const [tres] = workingFromReading([like(doc("D1", [[1, 1], [1, 2], [1, 3]], { twoSided: true }))], [], newId);
  assert.equal(isTwoSided(tres), false);
  const [dosPaginas] = workingFromReading([like(doc("D1", [[1, 1], [1, 2]]))], [], newId);
  assert.equal(isTwoSided(dosPaginas), false);
});

test("constructor: separar o unir a mano quita la marca de 2 caras", () => {
  const [w] = workingFromReading([like(doc("D1", [[1, 1], [2, 1]], { twoSided: true })), like(doc("D2", [[3, 1]]))], [], newId);
  const [, otro] = workingFromReading([like(doc("D1", [[1, 1], [2, 1]], { twoSided: true })), like(doc("D2", [[3, 1]]))], [], newId);
  const split = applyEdit([w], { op: "split", id: w.id, at: 1 }, "j", newId);
  assert.ok(split.ok && split.documents.every((d) => !d.reasons.some((r) => r.code === "two_sided")));
  const merged = applyEdit([w, otro], { op: "merge", ids: [w.id, otro.id] }, "j", newId);
  assert.ok(merged.ok && !merged.documents[0].reasons.some((r) => r.code === "two_sided"));
});

const dosCaras = (over: Partial<WorkingDocument> = {}, extra: Parameters<typeof working>[2] = {}) =>
  working("D1", [[1, 1], [2, 1]], { type: "degree", category: "academic", typeLabelEs: "Diploma", ...extra }, { pageCount: 2, reasons: [{ code: "two_sided", detail: "anverso y reverso de la misma hoja: 1 documento", documentId: "D1" }], ...over });
const files = [1, 2, 3].map((position) => ({ position, url: `https://x.public.blob.vercel-storage.com/${position}`, pageCount: 1, name: `foto${position}.jpg` }));

test("líneas fr>es: diploma de 2 caras = UNA línea de 35 €; con apostilla 40 €; el mismo de 2 páginas 40 €", () => {
  const r = buildLines([dosCaras()], files, "es");
  assert.deepEqual(r.blockers, []);
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0].unitPriceCents, 3500);
  assert.match(r.lines[0].tariffWhy[0], /anverso y reverso/);
  assert.equal(buildLines([dosCaras({}, { apostille: ap([[3, 1]], { number: "7" }) })], files, "es").lines[0].unitPriceCents, 4000);
  assert.equal(buildLines([dosCaras({ reasons: [] })], files, "es").lines[0].unitPriceCents, 4000);
});

const fileRow = (position: number): FileRow => ({ ...files[position - 1], sha256: null, state: "ok", reasonEs: null });
function lectura(documents: WorkingDocument[], reasons: unknown = []): Lectura {
  return { lote: { id: "L1", targetLang: "es", status: "ok", reasons } as unknown as LoteRow, files: [1, 2].map(fileRow), documents };
}

test("plan fr>es: 2 caras sale sin marca; si la lectura duda (pregunta de agrupación) → UNA línea «por verificar», sin bloqueo", () => {
  const firme = lectura([dosCaras()]);
  const [p] = planPorPar(firme, new Map(), dudasDeParticion(firme, null));
  assert.equal(p.payload!.lines.length, 1);
  assert.equal(p.payload!.lines[0].unitPrice, "35.00");
  assert.equal(porVerificar(p), 0);
  const duda = lectura([dosCaras()], [{ code: "partition_question", detail: "¿Las dos fotos son las dos caras del mismo diploma?" }]);
  const [q] = planPorPar(duda, new Map(), dudasDeParticion(duda, null));
  assert.deepEqual(q.lines.blockers, []);
  assert.equal(q.payload!.lines.length, 1);
  assert.match(q.payload!.lines[0].verify![0], /dos caras del mismo diploma/);
});

test("otros pares (RO>ES, caso 2026-00431): 2 caras = 1 documento para el tarifario y la línea se marca para verificar; nunca bajo el 25 %", () => {
  const ro = dosCaras({}, { sourceLang: "ro" });
  const c = claveDeDocumento(ro, "es");
  assert.ok(c.ok, "la marca de 2 caras no es una duda de la lectura");
  assert.equal(c.ok && c.clave.pages, 2);
  const precio = (clientCents: number, costCents: number): PreciosTarifario =>
    new Map([[ro.id, { ok: true, clientCents, costCents, rate: { status: "APPROVED", unit: "doc", costCents, clientCents, wordsRef: 200, docType: "degree", apostille: false, miembroId: "m1", miembroNombre: "Jurada RO", plazoDias: 2 } }]]);
  const l = lectura([ro]);
  const [p] = planPorPar(l, precio(4000, 3000), dudasDeParticion(l, null));
  assert.equal(p.lines.lines.length, 1, "un documento, no dos");
  assert.deepEqual(p.lines.lines[0].verify, [VERIFICAR_DOS_CARAS]);
  assert.equal(p.payload!.lines[0].unitPrice, "40.00");
  const [bajo] = planPorPar(l, precio(3500, 3000), dudasDeParticion(l, null));
  assert.equal(bajo.payload, null, "35 € con coste 30 € no llega al 25 % sobre la venta: a mano");
  assert.match(bajo.lines.blockers[0].detail, /25 %/);
  const manual = lectura([{ ...ro, manualPriceCents: 4500, manualCostCents: 3000 }]);
  assert.equal(porVerificar(planPorPar(manual, new Map(), [])[0]), 0, "precio puesto por una persona: nada que verificar");
});
