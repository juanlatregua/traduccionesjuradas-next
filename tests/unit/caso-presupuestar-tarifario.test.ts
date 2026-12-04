import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { startReading, type SourceRef } from "../../lib/lectura-constructor/run.ts";
import type { Reading } from "../../lib/lectura/index.ts";
import type { QuotePayload } from "../../lib/lectura-constructor/lines.ts";
import { conSombra, leerCaso, presupuestarCaso, type PresupuestarDeps, type PresupuestarInput, type Tarifario } from "../../lib/caso/presupuestar.ts";
import { cierreTarifario, precioDeTarifa, priceDocWithRate, type ClaveTarifa, type TarifaAprobada } from "../../lib/learned-rates-math.ts";
import { doc, reading as modelReading } from "./lectura/fixtures.ts";
import type { ReadDocumentRaw } from "../../lib/lectura/schema.ts";
import { memoryStore, newId } from "./lectura-constructor/fakes.ts";

const url = (n: string) => `https://x.public.blob.vercel-storage.com/${n}`;
const ref = (name: string): SourceRef => ({ name, url: url(name), mimeType: "application/pdf" });
const bytesOf = (r: SourceRef) => new TextEncoder().encode(r.url);
const sha = (r: SourceRef) => createHash("sha256").update(bytesOf(r)).digest("hex");
const meter = { attempts: 1, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, usages: [], cost: null, ms: 5, servedBy: ["m"] };

type Razon = { code: string; detail: string; documentId?: string };
function okReading(refs: SourceRef[], docs: ReadDocumentRaw[], reasons: Razon[] = []): Reading {
  const batch = { files: refs.map((r, i) => ({ index: i + 1, name: r.name, sha256: sha(r), pageCount: 1 })), duplicateFiles: [], skipped: [], pages: [], requestBytes: 8 };
  return {
    status: "ok", batch, reading: modelReading(docs),
    documents: docs.map((d) => ({ ...d, pageCount: d.parts.length, words: 200, wordsBasis: "exact" })),
    assessment: { clean: reasons.length === 0, reasons }, ...meter,
  } as never;
}

const rate = (o: Partial<TarifaAprobada> = {}): TarifaAprobada => ({
  status: "APPROVED", unit: "doc", costCents: 3000, clientCents: null, wordsRef: 200, docType: "birth_certificate", apostille: false,
  miembroId: "m-vanessa", miembroNombre: "Vanessa Bech", plazoDias: 2, ...o,
});

function harness(docs: ReadDocumentRaw[], tarifas: (c: ClaveTarifa) => TarifaAprobada | null, vivos: Set<string> = new Set(), reasons: Razon[] = []) {
  const mem = memoryStore();
  const calls: { payload: QuotePayload; tarifario: Tarifario | null }[] = [];
  const claves: ClaveTarifa[] = [];
  const deps: PresupuestarDeps = {
    leer: async (input) => {
      const r = await startReading(
        { store: mem.store, listFiles: async () => input.archivos, download: async (x) => bytesOf(x), read: async () => okReading(input.archivos, docs, reasons), now: () => new Date(), newId },
        { source: { casoId: input.casoId, sessionKey: input.sessionKey, quoteId: null }, targetLang: null, sourceLang: null, notes: input.notas, reread: false, by: "test" }
      );
      if (r.kind !== "done") return { ok: false, motivo: r.kind };
      return { ok: true, lectura: (await mem.store.get(r.loteId))! };
    },
    borrador: async (_input, payload, tarifario) => {
      const par = `${payload.sourceLang}>${payload.targetLang}`.toUpperCase();
      if (vivos.has(par)) return { skip: "el caso ya tiene el presupuesto 2026-0099" };
      vivos.add(par);
      calls.push({ payload, tarifario });
      return { quoteId: `q${calls.length}`, quoteNumber: `2026-000${calls.length}`, netEur: 0, totalEur: 0 };
    },
    enlazar: async () => {},
    aviso: async () => {},
    tarifa: async (c) => (claves.push(c), tarifas(c)),
  };
  return { deps, calls, claves };
}

const input = (archivos: SourceRef[]): PresupuestarInput => ({
  casoId: "c1", sessionKey: "exp:E1", archivos, origen: "bandeja-email", quien: "Mark", expedienteRef: "E1",
  contacto: { email: "m@x.es", phone: null, name: "Mark" }, locale: "es", notas: null, receivedAt: Date.now(),
});
const cert = (id: string, file: number, extra: Partial<ReadDocumentRaw> = {}) => doc(id, [[file, 1]], { typeLabelEs: "Acta de nacimiento", ...extra });
const cents = (s: string | undefined) => Math.round(Number(s) * 100);

test("EN>ES con tarifa aprobada: borrador con coste del jurado, venta ≥ coste/0,75, jurado y plazo de la tarifa", async () => {
  const h = harness([cert("D1", 1, { sourceLang: "en" })], () => rate());
  const r = await presupuestarCaso(h.deps, input([ref("en.pdf")]));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.deepEqual(r.pares.map((p) => [p.par, p.estado]), [["EN>ES", "borrador"]]);
  assert.deepEqual(h.claves, [{ lang: "en", direction: "to_es", docType: "birth_certificate", apostille: false, words: 200, pages: 1 }]);
  const [line] = h.calls[0].payload.lines;
  assert.equal(cents(line.supplierUnitCost), 3000);
  assert.equal(cents(line.unitPrice), priceDocWithRate(rate(), 200).clientCents, "misma cifra que autoQuoteFromPuertaSession");
  assert.ok(cents(line.unitPrice) * 75 >= 3000 * 100);
  assert.deepEqual(h.calls[0].tarifario, { miembroId: "m-vanessa", miembroNombre: "Vanessa Bech", deliveryTerm: "2-3 días hábiles", marginPct: 33 });
});

test("la lectura objeta «sin tarifa francesa» a todo par no-FR: eso no frena; una duda real del documento, sí", async () => {
  const en = [cert("D1", 1, { sourceLang: "en" })];
  const sinFr = harness(en, () => rate(), new Set(), [{ code: "pair_without_tariff", detail: "par en→es", documentId: "D1" }]);
  const r1 = await presupuestarCaso(sinFr.deps, input([ref("en.pdf")]));
  assert.equal(r1.kind === "leido" && r1.pares[0].estado, "borrador");
  const duda = harness(en, () => rate(), new Set(), [{ code: "missing_pages", detail: "faltan 1 página(s)", documentId: "D1" }]);
  const r2 = await presupuestarCaso(duda.deps, input([ref("en.pdf")]));
  assert.equal(r2.kind === "leido" && r2.pares[0].estado, "a_mano");
  assert.equal(duda.claves.length, 0);
});

test("DE>ES: alemán a ciegas (17-nov) y sin precio por página: a mano aunque haya tarifa aprobada", async () => {
  const h = harness([cert("D1", 1, { sourceLang: "de" })], () => rate());
  const r = await presupuestarCaso(h.deps, input([ref("de.pdf")]));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.equal(r.pares[0].estado, "a_mano");
  assert.match("detalle" in r.pares[0] ? r.pares[0].detalle : "", /a ciegas/);
  assert.equal(h.calls.length, 0);
});

test("par sin tarifa aprobada: a mano, nunca un precio inventado", async () => {
  const h = harness([cert("D1", 1, { sourceLang: "pt" })], () => null);
  const r = await presupuestarCaso(h.deps, input([ref("pt.pdf")]));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.equal(r.pares[0].estado, "a_mano");
  assert.match("detalle" in r.pares[0] ? r.pares[0].detalle : "", /sin tarifa aprobada para PT>ES/);
  assert.equal(h.calls.length, 0);
});

test("venta fijada en la tarifa bajo el 25 % sobre la venta: a mano", async () => {
  const h = harness([cert("D1", 1, { sourceLang: "en" })], () => rate({ costCents: 4000, clientCents: 5000 }));
  const r = await presupuestarCaso(h.deps, input([ref("en.pdf")]));
  assert.equal(r.kind === "leido" && r.pares[0].estado, "a_mano");
  assert.equal(h.calls.length, 0);
});

test("idiomas sin jurado (ru, el…): a mano sin consultar el tarifario", async () => {
  const h = harness([cert("D1", 1, { sourceLang: "ru" }), cert("D2", 2, { sourceLang: "el" })], () => rate());
  const r = await presupuestarCaso(h.deps, input([ref("ru.pdf"), ref("el.pdf")]));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.deepEqual(r.pares.map((p) => p.estado), ["a_mano", "a_mano"]);
  assert.equal(h.claves.length, 0);
  assert.equal(h.calls.length, 0);
});

test("dos jurados distintos en el mismo par: a mano (misma regla que el tarifario)", async () => {
  const h = harness([cert("D1", 1, { sourceLang: "en" }), cert("D2", 2, { sourceLang: "en", type: "degree", typeLabelEs: "Título" })], (c) =>
    rate(c.docType === "degree" ? { docType: "degree", miembroId: "m-otro", miembroNombre: "Otro" } : {})
  );
  const r = await presupuestarCaso(h.deps, input([ref("a.pdf"), ref("b.pdf")]));
  assert.match(r.kind === "leido" && "detalle" in r.pares[0] ? r.pares[0].detalle : "", /jurados distintos/);
  assert.equal(h.calls.length, 0);
});

test("FR+EN en el mismo caso: dos borradores, uno por par; FR con la tarifa de Juan (sin tarifario)", async () => {
  const h = harness([cert("D1", 1), cert("D2", 2, { sourceLang: "en" })], () => rate());
  const r = await presupuestarCaso(h.deps, input([ref("fr.pdf"), ref("en.pdf")]));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.deepEqual(r.pares.map((p) => [p.par, p.estado]), [["FR>ES", "borrador"], ["EN>ES", "borrador"]]);
  assert.deepEqual(h.calls.map((c) => [c.payload.sourceLang, c.tarifario?.miembroId ?? null]), [["fr", null], ["en", "m-vanessa"]]);
  assert.equal(h.claves.length, 1, "el tarifario solo se consulta para EN");
});

test("FR+EN con EN>ES ya vivo en el caso: solo se crea el FR", async () => {
  const h = harness([cert("D1", 1), cert("D2", 2, { sourceLang: "en" })], () => rate(), new Set(["EN>ES"]));
  const r = await presupuestarCaso(h.deps, input([ref("fr.pdf"), ref("en.pdf")]));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.deepEqual(r.pares.map((p) => [p.par, p.estado]), [["FR>ES", "borrador"], ["EN>ES", "vivo"]]);
  assert.equal(h.calls.length, 1);
});

test("shadow: el evento registra también el par EN>ES con su coste y jurado, sin crear nada", async () => {
  const h = harness([cert("D1", 1), cert("D2", 2, { sourceLang: "en" })], () => rate());
  const eventos: Record<string, unknown>[] = [];
  await conSombra(async () => ({ result: "drafted" }), {
    hayTiempo: () => true,
    leer: () => leerCaso(h.deps, input([ref("fr.pdf"), ref("en.pdf")])),
    resumenViejo: async () => ({ totalEur: null, lineas: [], detalle: "" }),
    evento: async (p) => void eventos.push(p),
  });
  const pares = (eventos[0].nuevo as { pares: { par: string; jurado?: string; lineas: { costeEur?: number }[] }[] }).pares;
  assert.deepEqual(pares.map((p) => [p.par, p.jurado ?? null, p.lineas[0].costeEur ?? null]), [["FR>ES", null, null], ["EN>ES", "Vanessa Bech", 30]]);
  assert.equal(h.calls.length, 0);
});

test("precioDeTarifa / cierreTarifario: las reglas de autoQuoteFromPuertaSession", () => {
  const k: ClaveTarifa = { lang: "en", direction: "to_es", docType: "birth_certificate", apostille: false, words: 200, pages: 1 };
  assert.deepEqual(precioDeTarifa(k, null), { ok: false, reason: "sin tarifa aprobada para EN>ES · birth_certificate (200 pal.)" });
  const bajo = precioDeTarifa(k, rate({ costCents: 4000, clientCents: 4200 }));
  assert.equal(bajo.ok, false);
  assert.match(bajo.ok ? "" : bajo.reason, /^margen insuficiente en EN>ES/);
  const p = precioDeTarifa(k, rate());
  assert.ok(p.ok);
  const muchos = Array.from({ length: 16 }, () => ({ rate: rate(), clientCents: 4000, costCents: 3000 }));
  assert.deepEqual(cierreTarifario(muchos), { ok: false, reason: "importe 640.00 € por encima del tope automático" });
  assert.deepEqual(cierreTarifario([{ rate: rate({ plazoDias: null }), clientCents: 4000, costCents: 3000 }]), {
    ok: true, miembroId: "m-vanessa", miembroNombre: "Vanessa Bech", deliveryTerm: "3-4 días hábiles", subtotalCents: 4000, costTotalCents: 3000, marginPct: 33,
  });
});

test("el alta del par no-FR sigue siendo borrador (send:false) con procedencia learned-rate; autoQuote usa las mismas funciones", () => {
  const src = readFileSync(new URL("../../lib/caso/presupuestar-server.ts", import.meta.url), "utf8");
  assert.match(src, /send: false/);
  assert.match(src, /channelPriceSource: t \? "learned-rate" : "fr-tarifa"/);
  assert.doesNotMatch(src, /finalizeAndSendQuote|send: true/);
  const lr = readFileSync(new URL("../../lib/learned-rates.ts", import.meta.url), "utf8");
  const auto = lr.slice(lr.indexOf("export async function autoQuoteFromPuertaSession"));
  assert.match(auto, /precioDeTarifa\(info, await findApprovedRate\(info\)\)/);
  assert.match(auto, /cierreTarifario\(priced\)/);
  const bandeja = readFileSync(new URL("../../lib/agente-bandeja.ts", import.meta.url), "utf8");
  assert.doesNotMatch(bandeja, /startsWith\("FR>"\)\)\) return viejo\(\)/);
});
