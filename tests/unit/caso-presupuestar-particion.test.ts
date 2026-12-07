import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { startReading, type StartDeps, type StartInput } from "../../lib/lectura-constructor/run.ts";
import { sameOwner } from "../../lib/lectura-constructor/owner.ts";
import type { Reading } from "../../lib/lectura/index.ts";
import { assessReading } from "../../lib/lectura/assess.ts";
import { READING_SYSTEM_PROMPT } from "../../lib/lectura/prompt.ts";
import { dudasDeParticion, planPorPar, porVerificar, type Lectura } from "../../lib/caso/presupuestar.ts";
import type { FileRow, LoteRow } from "../../lib/lectura-constructor/store.ts";
import type { WorkingDocument } from "../../lib/lectura-constructor/documents.ts";
import { doc, reading as modelReading } from "./lectura/fixtures.ts";
import { memoryStore, newId, working } from "./lectura-constructor/fakes.ts";

// --- Huella: la lectura de los mismos archivos solo se reutiliza dentro de su dueño ---

const bytes = new Uint8Array([37, 80, 68, 70, 45, 9]);
const refs = [{ name: "a.pdf", url: "https://x.public.blob.vercel-storage.com/a.pdf", mimeType: "application/pdf" }];
const meter = { attempts: 1, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, usages: [], cost: null, ms: 5, servedBy: ["m"] };
function ok(): Reading {
  const d = doc("D1", [[1, 1]]);
  const batch = { files: [{ index: 1, name: "a.pdf", sha256: createHash("sha256").update(bytes).digest("hex"), pageCount: 1 }], duplicateFiles: [], skipped: [], pages: [], requestBytes: 6 };
  return { status: "ok", batch, reading: modelReading([d]), documents: [{ ...d, pageCount: 1, words: 100, wordsBasis: "exact" }], assessment: { clean: true, reasons: [] }, ...meter } as never;
}
const src = (casoId: string | null, sessionKey: string | null, quoteId: string | null = null) => ({ casoId, sessionKey, quoteId });

test("huella: otro caso u otra sesión fuera del caso no heredan la lectura; el mismo caso sí", async () => {
  const mem = memoryStore();
  let reads = 0;
  const deps: StartDeps = { store: mem.store, listFiles: async () => refs, download: async () => bytes, read: async () => (reads++, ok()), now: () => new Date(), newId };
  const start = (source: StartInput["source"]) => startReading(deps, { source, targetLang: "es", sourceLang: null, notes: null, reread: false, by: "t" });
  const a = await start(src("cA", "exp:A"));
  assert.equal(reads, 1);
  const otroCaso = await start(src("cB", "exp:B"));
  assert.equal(reads, 2, "otro caso lee de nuevo");
  assert.notEqual(otroCaso.kind === "done" && otroCaso.loteId, a.kind === "done" && a.loteId);
  const prueba = await start(src(null, "prueba8dic:1"));
  assert.equal(reads, 3, "una sesión sin caso no hereda la lectura de un caso");
  const mismoCaso = await start(src("cA", "entrada:x"));
  assert.equal(reads, 3);
  assert.equal(mismoCaso.kind === "done" && mismoCaso.reused, true);
  assert.equal(mismoCaso.kind === "done" && mismoCaso.loteId, a.kind === "done" && a.loteId);
  const otraVez = await start(src(null, "prueba8dic:1"));
  assert.equal(otraVez.kind === "done" && otraVez.loteId, prueba.kind === "done" && prueba.loteId, "su propia lectura sí");
  assert.equal(reads, 3);
});

test("sameOwner: caso manda; sin caso, sesión y presupuesto distintos no comparten", () => {
  assert.equal(sameOwner(src("c1", "exp:1"), src("c1", "exp:2")), true);
  assert.equal(sameOwner(src("c1", null), src("c2", null)), false);
  assert.equal(sameOwner(src("c1", "exp:1"), src(null, "prueba:1")), false);
  assert.equal(sameOwner(src(null, null, "q1"), src(null, null, "q2")), false);
  assert.equal(sameOwner(src("c1", "exp:1"), src(null, null, "q1")), true);
  assert.equal(sameOwner(src(null, null), src(null, null)), true);
});

// --- La lectura convierte sus dudas de agrupación en un motivo que frena ---

test("assess: pregunta de documentos que faltan o de agrupación → partition_question", () => {
  const q = (kind: "missing_documents" | "grouping" | "illegible") => ({ kind, aboutParts: [], aboutDocumentId: null, textEs: `duda ${kind}` });
  const codes = (k: Parameters<typeof q>[0]) =>
    assessReading({ skipped: [] }, modelReading([doc("D1", [[1, 1]])], { questions: [q(k)] })).reasons.filter((r) => r.code === "partition_question").map((r) => r.detail);
  assert.deepEqual(codes("missing_documents"), ["duda missing_documents"]);
  assert.deepEqual(codes("grouping"), ["duda grouping"]);
  assert.deepEqual(codes("illegible"), []);
});

test("prompt: el nombre del archivo puede anunciar documentos que faltan; una certificación de copias no tiene anexos", () => {
  assert.match(READING_SYSTEM_PROMPT, /el nombre que el cliente ha puesto a un archivo dicen que hay más documentos/);
  assert.match(READING_SYSTEM_PROMPT, /NO las convierte en anexos/);
});

// --- presupuestar: una duda de partición nunca bloquea la separación; marca las líneas para verificar ---

const file = (position: number, name: string): FileRow => ({ position, name, url: `https://x.public.blob.vercel-storage.com/${position}`, sha256: null, pageCount: 1, state: "ok", reasonEs: null });
function lectura(documents: WorkingDocument[], names: string[], reasons: unknown = []): Lectura {
  const lote = { id: "L1", targetLang: "es", status: "ok", reasons } as unknown as LoteRow;
  return { lote, files: names.map((n, i) => file(i + 1, n)), documents: documents.map((d, i) => ({ ...d, position: i })) };
}
const att = (id: string, fileIndex: number, label: string, holder = "A. B.") =>
  working(id, [[fileIndex, 1]], { type: "other", typeLabelEs: label, holder });
const detalles = (l: Lectura, texto: string | null) => dudasDeParticion(l, texto).map((d) => d.detail);

test("cliente habla de varios documentos y la lectura ve uno: línea marcada, no bloqueada (el caso de las 5 attestations en 1)", () => {
  const l = lectura([att("D1", 1, "Certificado de empresa")], ["attestation.pdf"]);
  assert.equal(detalles(l, "Solicito presupuesto de la traducción de varios documentos que adjunto").length, 1);
  const [plan] = planPorPar(l, new Map(), dudasDeParticion(l, "varios documentos"));
  assert.deepEqual(plan.lines.blockers, [], "la duda no es un bloqueo");
  assert.equal(plan.payload!.lines.length, 1, "el par sale con su línea");
  assert.match(plan.payload!.lines[0].verify![0], /varios documentos/);
  assert.equal(porVerificar(plan), 1);
});

test("«N uds» o «N documentos» distinto de lo leído frena; igual, no", () => {
  const dos = lectura([att("D1", 1, "Certificado (Empresa A)"), att("D2", 2, "Certificado (Empresa B)")], ["a.pdf", "b.pdf"]);
  assert.match(detalles(dos, "son 5 attestations employeur (5 uds)")[0], /5 .*2 documento/);
  assert.deepEqual(detalles(dos, "le adjunto 2 documentos, 3 páginas en total"), []);
  assert.deepEqual(detalles(dos, null), []);
});

test("el nombre del archivo anuncia otros que no han llegado: frena", () => {
  const l = lectura([att("D1", 1, "Adenda al contrato")], ["1796298339962-Como este hay otros dos mas_ con fechas diferentes.pdf"]);
  assert.match(detalles(l, null)[0], /otros dos mas/);
  assert.deepEqual(detalles(lectura([att("D1", 1, "Adenda")], ["1796590840428-SKM_C30821041510031 Attestation.pdf", "foto 3.jpg"]), null), []);
});

test("documentos casi iguales sacados del mismo archivo frenan; de archivos distintos, no", () => {
  const b = (id: string, f: number, label: string) => working(id, [[f, id === "D2" ? 2 : 1]], { type: "grades", typeLabelEs: label, holder: "X Y" });
  const mismo = lectura([b("D1", 1, "Boletín de notas (Lycée, 1.er semestre, curso 2025/2026)"), b("D2", 1, "Boletín de notas (Lycée, 2.º semestre, curso 2025/2026)")], ["b.pdf"]);
  assert.match(detalles(mismo, null)[0], /casi iguales/);
  const distintos = lectura([b("D1", 1, "Boletín de notas (Lycée, 1.er semestre)"), b("D3", 2, "Boletín de notas (Lycée, 2.º semestre)")], ["b1.pdf", "b2.pdf"]);
  assert.deepEqual(detalles(distintos, null), []);
});

test("un documento con anexos dentro y la duda de la lectura frenan", () => {
  const conAnexos = working("D1", [[1, 1]], { type: "other", typeLabelEs: "Certificación de solicitor", annexes: [{ labelEs: "Certificado GCSE", parts: [{ fileIndex: 1, page: 2 }] }] });
  assert.match(detalles(lectura([conAnexos], ["x.pdf"]), null)[0], /anexo/);
  const l = lectura([att("D1", 1, "Certificado")], ["x.pdf"], [{ code: "partition_question", detail: "¿Faltan los otros dos?" }]);
  assert.match(detalles(l, null)[0], /Faltan los otros dos/);
});

test("sin dudas, fr>es sigue presupuestando solo", () => {
  const l = lectura([att("D1", 1, "Certificado (Empresa A)"), att("D2", 2, "Certificado (Empresa B)")], ["a.pdf", "b.pdf"]);
  const [plan] = planPorPar(l, new Map(), dudasDeParticion(l, "Adjunto dos certificados"));
  assert.ok(plan.payload);
  assert.equal(plan.payload!.lines.length, 2);
});

// --- Falsos positivos que dejarían el motor inútil: nada de esto es un número de documentos ---

test("no frena por «once the documents», el «dos» portugués, páginas, fechas, teléfonos ni archivos numerados", () => {
  const uno = lectura([att("D1", 1, "Certificado")], ["a.pdf"]);
  for (const texto of [
    "Please let me know once the documents are translated",
    "Bom dia, preciso da tradução juramentada dos documentos em anexo",
    "Necesito la traducción de las 2 páginas del certificado",
    "Lo necesito para el 15 de enero, certificados aparte no hay",
    "Lo necesito para el 15 de enero certificados aparte",
    "Bonjour, j'ai besoin de la traduction de deux pages du diplôme",
    "Mi teléfono es 612 34 56 78, documentos adjuntos",
    "Necesito traducir este documento en 2 días",
    "Ich brauche die Übersetzung in 3 Tagen",
  ]) assert.deepEqual(detalles(uno, texto), [], texto);
  const tres = lectura([att("D1", 1, "Pasaporte"), att("D2", 2, "Certificado"), att("D3", 3, "Título")], ["1 pasaporte.pdf", "2 certificado.pdf", "3_titulo.pdf", "WhatsApp Image 2026-12-07 at 10.15.32.jpeg"]);
  assert.deepEqual(detalles(tres, null), [], "el cliente numera sus archivos");
});

test("el recuento del cliente frena en es/en/fr/pt/de cuando no cuadra, y no cuando cuadra o suma", () => {
  const uno = lectura([att("D1", 1, "Certificado")], ["a.pdf"]);
  for (const texto of [
    "los dos documentos que le mando",
    "I have three certificates to translate",
    "Je vous envoie trois attestations",
    "Preciso de dois documentos traduzidos",
    "Ich brauche zwei Urkunden übersetzt",
    "Hay mehrere Dokumente",
    "several documents attached",
    "plusieurs documents",
    "le mando el resto mañana",
    "I will send 2 more tomorrow",
  ]) assert.equal(detalles(uno, texto).length >= 1, true, texto);
  const cinco = lectura([1, 2, 3, 4, 5].map((i) => att(`D${i}`, i, `Certificado (Empresa ${"ABCDE"[i - 1]})`)), ["a.pdf", "b.pdf", "c.pdf", "d.pdf", "e.pdf"]);
  assert.deepEqual(detalles(cinco, "Adjunto 2 certificados y 3 diplomas"), [], "2 + 3 = 5 leídos");
  assert.deepEqual(detalles(cinco, "Son cinco documentos"), []);
  assert.match(detalles(cinco, "Adjunto 2 certificados y 4 diplomas")[0], /habla de 2/);
});

test("anexos y casi-iguales marcan SU documento; el recuento del cliente y la pregunta de la lectura, todas las líneas del par", () => {
  const conAnexos = working("D1", [[1, 1]], { type: "other", typeLabelEs: "Certificación de solicitor", annexes: [{ labelEs: "Certificado GCSE", parts: [{ fileIndex: 1, page: 2 }] }] });
  const limpio = att("D2", 2, "Certificado de empresa");
  const l = lectura([conAnexos, limpio], ["x.pdf", "y.pdf"]);
  const dudas = dudasDeParticion(l, null);
  assert.deepEqual(dudas.map((d) => d.documentId), ["w-D1"]);
  const [plan] = planPorPar(l, new Map(), dudas);
  assert.equal(plan.payload!.lines.length, 2, "se separan los dos documentos, en orden");
  assert.match(plan.lines.lines[0].verify[0], /anexo/);
  assert.deepEqual(plan.lines.lines[1].verify, [], "el otro documento no hereda la duda");
  assert.equal(plan.payload!.lines[1].verify, undefined);

  const b = (id: string, page: number, label: string) => working(id, [[1, page]], { type: "grades", typeLabelEs: label, holder: "X Y" });
  const gemelos = lectura([b("D1", 1, "Boletín de notas (1.er semestre)"), b("D2", 2, "Boletín de notas (2.º semestre)"), att("D3", 2, "Pasaporte")], ["b.pdf", "p.pdf"]);
  const [pg] = planPorPar(gemelos, new Map(), dudasDeParticion(gemelos, null));
  assert.deepEqual(pg.lines.lines.map((x) => x.verify.length), [1, 1, 0], "los dos casi iguales, no el tercero");

  const dos = lectura([att("D1", 1, "Certificado (Empresa A)"), att("D2", 2, "Certificado (Empresa B)")], ["a.pdf", "b.pdf"], [{ code: "partition_question", detail: "¿Faltan los otros dos?" }]);
  const todas = dudasDeParticion(dos, "son 5 attestations");
  assert.ok(todas.every((d) => d.documentId === null));
  const [pd] = planPorPar(dos, new Map(), todas);
  assert.deepEqual(pd.lines.lines.map((x) => x.verify.length), [2, 2], "pregunta de la lectura + recuento, en las dos líneas");
  assert.equal(pd.payload!.lines.length, 2);
});

test("una marca de partición no quita el bloqueo de un par sin tarifa: sigue sin payload (y es eso lo que pide precio a lavori)", () => {
  const l = lectura([working("D1", [[1, 1]], { type: "other", typeLabelEs: "Certificado", holder: "A. B.", sourceLang: "en" })], ["a.pdf"]);
  const [plan] = planPorPar(l, new Map(), dudasDeParticion(l, "I have three certificates"));
  assert.equal(plan.payload, null);
  assert.equal(plan.tarifario, null);
});

test("sameOwner: un lote sin dueño (agrupar expediente) lo reutiliza cualquiera; un presupuesto ajeno, no", () => {
  assert.equal(sameOwner(src(null, null), src("c1", "exp:1")), true);
  assert.equal(sameOwner(src("c1", "exp:1"), src(null, null)), true);
  assert.equal(sameOwner(src(null, "exp:1"), src("c1", "exp:1")), true, "la sesión antes de tener caso");
  assert.equal(sameOwner(src("c1", "exp:1", "q1"), src("c2", "exp:1")), false, "casos distintos aunque compartan sesión");
  assert.equal(sameOwner(src(null, "s1", "q1"), src(null, "s1", "q2")), false);
});
