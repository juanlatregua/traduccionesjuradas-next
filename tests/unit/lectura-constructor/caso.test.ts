import test from "node:test";
import assert from "node:assert/strict";
import { handleConfirm, handleEdit, handleGet, handleStart, type ApiDeps } from "../../../lib/lectura-constructor/api.ts";
import { startReading } from "../../../lib/lectura-constructor/run.ts";
import { casoPresupuestoOn, lecturaApiOn, lecturaConstructorOn } from "../../../lib/lectura-constructor/flag.ts";
import { anclaDelCaso, loteDelPar, mismoOrigen, paresDelCaso, quoteRequestBody, seccionesPresupuesto, staleFiles } from "../../../lib/lectura-constructor/caso.ts";
import type { Reading } from "../../../lib/lectura/index.ts";
import { doc, reading as modelReading } from "../lectura/fixtures.ts";
import { memoryStore, newId } from "./fakes.ts";

const req = (body?: unknown) => new Request("http://local/x", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const source = { kind: "caso", casoId: "c1" };

function okReading(): Reading {
  const docs = [doc("D1", [[1, 1]])];
  return {
    status: "ok",
    batch: { files: [{ index: 1, name: "a.pdf", sha256: "s1", pageCount: 1 }], duplicateFiles: [], skipped: [], pages: [], requestBytes: 1 },
    reading: modelReading(docs),
    documents: docs.map((d) => ({ ...d, pageCount: d.parts.length, words: 150, wordsBasis: "exact" })),
    assessment: { clean: true, reasons: [] },
    attempts: 1, usage: {}, usages: [], cost: null, ms: 1, servedBy: [],
  } as never;
}

function deps(over: Partial<ApiDeps> = {}) {
  const mem = memoryStore();
  let reads = 0;
  const d: ApiDeps = {
    enabled: () => true,
    auth: async () => ({ ok: true, email: "juan@x" }),
    rateLimit: async () => ({ ok: true, retryAfterSec: 0 }),
    store: mem.store,
    start: (input) =>
      startReading(
        { store: mem.store, listFiles: async () => [{ name: "a.pdf", url: "https://x/a", mimeType: null }], download: async () => new Uint8Array([1]), read: async () => (reads++, okReading()), now: () => new Date(), newId },
        input,
      ),
    readyToRead: () => null,
    findQuote: async (id) => ({ id, casoId: "c1", sourceLang: "fr", targetLang: "es" }),
    newId,
    ...over,
  };
  return { d, mem, reads: () => reads };
}

const viewOf = (r: { body: unknown }) => (r.body as { view: { lote: { id: string; targetLang: string; updatedAt: string; quoteId: string | null }; documents: { id: string }[]; payload: Record<string, unknown> | null } }).view;

test("flag: CASO_PRESUPUESTO opens the lectura endpoints without opening the constructor screen", () => {
  assert.equal(casoPresupuestoOn({}), false);
  assert.equal(casoPresupuestoOn({ CASO_PRESUPUESTO: "true" }), false);
  assert.equal(casoPresupuestoOn({ CASO_PRESUPUESTO: " ON " }), true);
  assert.equal(lecturaApiOn({}), false, "off: endpoints as today (404)");
  assert.equal(lecturaApiOn({ CASO_PRESUPUESTO: "on" }), true);
  assert.equal(lecturaApiOn({ LECTURA_CONSTRUCTOR: "on" }), true);
  assert.equal(lecturaConstructorOn({ CASO_PRESUPUESTO: "on" }), false, "/zona-traductor/lectura still depends only on LECTURA_CONSTRUCTOR");
});

test("pares: Caso.pares + entradas, deduped; unknown source dropped when the target has a known one", () => {
  const p = paresDelCaso(["FR>ES"], [{ sourceLang: "fr", targetLang: null, targetLangs: ["es", "en"] }, { sourceLang: "unknown", targetLang: "es", targetLangs: [] }, { sourceLang: "ar", targetLang: "ar", targetLangs: [] }]);
  assert.deepEqual(p.map((x) => x.par), ["FR>ES", "FR>EN"]);
  assert.deepEqual(paresDelCaso([], [{ sourceLang: null, targetLang: "de", targetLangs: [] }]), [{ par: "?>DE", sourceLang: null, targetLang: "de" }]);
  assert.deepEqual(paresDelCaso([], []), []);
});

test("secciones: a pair with a live quote offers no new reading; dead quotes don't count", () => {
  const q = (id: string, targetLang: string, extra: Record<string, unknown> = {}) => ({
    id, status: "DRAFT", deletedAt: null, lostReason: null, liveCasoKey: "c1", createdAt: new Date(), sourceLang: "fr", targetLang, ...extra,
  });
  const pares = paresDelCaso(["FR>ES", "FR>EN", "FR>DE"], []);
  const quotes = [q("qes", "es"), q("qen", "en", { deletedAt: new Date() }), q("qde", "de", { status: "SENT", lostReason: "precio", lostReasonNote: "a mano" })];
  const s = seccionesPresupuesto(pares, quotes, "c1");
  assert.deepEqual(s.map((x) => [x.par.par, x.vivo?.id ?? null]), [["FR>ES", "qes"], ["FR>EN", null], ["FR>DE", null]]);
  assert.equal(seccionesPresupuesto([], [], "c1").length, 1, "sin par conocido: una sección donde se escribe el destino");
  const unknown = seccionesPresupuesto(paresDelCaso([], [{ sourceLang: null, targetLang: "es", targetLangs: [] }]), quotes, "c1");
  assert.equal(unknown[0].vivo?.id, "qes");
});

test("loteDelPar: same fingerprint first, then newest towards that target, never another target", () => {
  const at = (m: number) => new Date(2026, 11, 3, 10, m);
  const lotes = [
    { id: "es-old", fingerprint: "fp-es", targetLang: "es", createdAt: at(1) },
    { id: "es-new-files", fingerprint: "fp-es-2", targetLang: "es", createdAt: at(5) },
    { id: "en", fingerprint: "fp-en", targetLang: "en", createdAt: at(9) },
  ];
  assert.deepEqual(loteDelPar(lotes, "fp-es", "es"), { lote: lotes[0], exact: true });
  assert.deepEqual(loteDelPar(lotes, "fp-x", "es"), { lote: lotes[1], exact: false }, "otra huella: solo para enseñarla");
  assert.equal(loteDelPar(lotes, "fp-x", "de"), null);
  assert.equal(loteDelPar(lotes, null, null), null);
  assert.equal(loteDelPar(lotes, "fp-x", "es", new Set(["es-new-files", "es-old"])), null, "una lectura no sale en dos pares");
  assert.equal(mismoOrigen([{ included: true, sourceLang: "fr" }, { included: false, sourceLang: "ar" }], "fr"), true);
  assert.equal(mismoOrigen([{ included: true, sourceLang: "ar" }], "fr"), false);
  assert.equal(mismoOrigen([], "fr"), false);
});

test("one lote per (caso, target): each pair reads its own, a second start of the same pair reuses it", async () => {
  const { d, reads } = deps();
  const es = viewOf(await handleStart(req({ source, targetLang: "es", sourceLang: "fr" }), d));
  const en = viewOf(await handleStart(req({ source, targetLang: "en", sourceLang: "fr" }), d));
  assert.notEqual(es.lote.id, en.lote.id);
  assert.equal(es.lote.targetLang, "es");
  assert.equal(en.lote.targetLang, "en");
  const again = await handleStart(req({ source, targetLang: "es", sourceLang: "fr" }), d);
  assert.equal(viewOf(again).lote.id, es.lote.id);
  assert.equal((again.body as { reused: boolean }).reused, true);
  assert.equal(reads(), 2);
});

test("payload to POST /api/quotes carries the caso, the pair and the supplier cost", async () => {
  const { d } = deps();
  const v = viewOf(await handleStart(req({ source, targetLang: "es" }), d));
  const after = viewOf(await handleEdit(req({ op: "setPrice", id: v.documents[0].id, price: "50", cost: "30" }), v.lote.id, d));
  const c = viewOf(await handleConfirm(req({ expectedUpdatedAt: after.lote.updatedAt }), v.lote.id, d));
  const body = quoteRequestBody(c.payload as never, { kind: "caso", casoId: "c1" }, { name: " Ana ", email: "a@x.es ", phone: "" }, null);
  assert.equal(body.casoId, "c1");
  assert.equal(body.sourceLang, "fr");
  assert.equal(body.targetLang, "es");
  assert.equal(body.lines[0].unitPrice, "50.00");
  assert.equal(body.lines[0].supplierUnitCost, "30.00");
  assert.equal(body.customerEmail, "a@x.es");
  assert.equal(body.customerPhone, undefined);
  assert.equal("casoId" in quoteRequestBody(c.payload as never, { kind: "session" }, { name: "A", email: "a@x", phone: "" }, null), false);
});

test("double creation: confirm twice and link two drafts at once → one confirmation, one linked quote", async () => {
  const { d } = deps();
  const v = viewOf(await handleStart(req({ source, targetLang: "es" }), d));
  const seen = viewOf(await handleEdit(req({ op: "setPrice", id: v.documents[0].id, price: "50", cost: null }), v.lote.id, d)).lote.updatedAt;
  const [c1, c2] = await Promise.all([handleConfirm(req({ expectedUpdatedAt: seen }), v.lote.id, d), handleConfirm(req({ expectedUpdatedAt: seen }), v.lote.id, d)]);
  assert.ok([c1.status, c2.status].includes(200));
  assert.ok([c1.status, c2.status].every((s) => s === 200 || s === 409));
  assert.equal((await d.store.get(v.lote.id))!.lote.status, "confirmed");
  const [l1, l2] = await Promise.all([
    handleEdit(req({ op: "linkQuote", quoteId: "qA" }), v.lote.id, d),
    handleEdit(req({ op: "linkQuote", quoteId: "qB" }), v.lote.id, d),
  ]);
  assert.deepEqual([l1.status, l2.status].sort(), [200, 409]);
  const linked = (await d.store.get(v.lote.id))!.lote.quoteId;
  assert.ok(linked === "qA" || linked === "qB");
  assert.equal(viewOf(await handleEdit(req({ op: "linkQuote", quoteId: linked! }), v.lote.id, d)).lote.quoteId, linked, "the second tab finds the linked quote");
});

test("staleFiles: any file added or removed since the reading", () => {
  const files = [{ url: "https://x/a" }, { url: "https://x/b" }, { url: null }];
  assert.equal(staleFiles(files, ["https://x/b", "https://x/a"]), false);
  assert.equal(staleFiles(files, ["https://x/a", "https://x/b", "https://x/c"]), true);
  assert.equal(staleFiles(files, ["https://x/a"]), true);
});

test("server: a caso reading whose files changed is shown but never confirmed nor linked", async () => {
  let urls = ["https://x/a"];
  const { d } = deps({ currentUrls: async () => urls });
  const v = viewOf(await handleStart(req({ source, targetLang: "es" }), d));
  assert.equal((v as unknown as { stale: boolean }).stale, false);
  const priced = viewOf(await handleEdit(req({ op: "setPrice", id: v.documents[0].id, price: "50", cost: null }), v.lote.id, d));

  urls = ["https://x/a", "https://x/nuevo"];
  const before = await handleConfirm(req({ expectedUpdatedAt: priced.lote.updatedAt }), v.lote.id, d);
  assert.equal(before.status, 409);
  assert.equal((before.body as { stale: boolean }).stale, true);
  assert.equal((await d.store.get(v.lote.id))!.lote.status, "ok");

  urls = ["https://x/a"];
  const c = await handleConfirm(req({ expectedUpdatedAt: priced.lote.updatedAt }), v.lote.id, d);
  assert.equal(c.status, 200);

  urls = ["https://x/a", "https://x/nuevo"];
  const got = (await handleGet(req(), v.lote.id, d)).body as { view: { stale: boolean; ready: boolean } };
  assert.equal(got.view.stale, true);
  assert.equal(got.view.ready, false);
  const link = await handleEdit(req({ op: "linkQuote", quoteId: "qA" }), v.lote.id, d);
  assert.equal(link.status, 409);
  assert.equal((await d.store.get(v.lote.id))!.lote.quoteId, null);
});

test("server: non-caso readings are not checked against the caso files", async () => {
  const { d } = deps({ currentUrls: async () => ["https://x/otro"] });
  const v = viewOf(await handleStart(req({ source: { kind: "session", sessionKey: "exp:EXP-AAAAAA" }, targetLang: "es" }), d));
  assert.equal((v as unknown as { stale: boolean }).stale, false);
});

test("ancla del caso: only when the quote's client is the caso's client", () => {
  const caso = { email: "ana@gmail.com", phone9: "600111222" };
  assert.equal(anclaDelCaso({ email: "Ana@Gmail.com" }, caso), true);
  assert.equal(anclaDelCaso({ email: "otra@gmail.com", phone: "600111222" }, { email: null, phone9: "600111222" }), true, "solo teléfono, el caso sin email");
  assert.equal(anclaDelCaso({ email: "otra@gmail.com", phone: "600111222" }, caso), false, "mismo teléfono, otro email: posible, no se ata");
  assert.equal(anclaDelCaso({ email: "otra@gmail.com" }, caso), false);
  assert.equal(anclaDelCaso({ email: "" }, { email: null, phone9: null }), false);
});
