import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { startReading, type SourceRef } from "../../lib/lectura-constructor/run.ts";
import type { Reading } from "../../lib/lectura/index.ts";
import {
  acuseSinPrecio,
  carrilSinTarifa,
  presupuestarCaso,
  puertaLecturaModo,
  type Muestra,
  type PedidoPrecio,
  type PedidoResultado,
  type PresupuestarDeps,
  type PresupuestarInput,
} from "../../lib/caso/presupuestar.ts";
import type { TarifaAprobada } from "../../lib/learned-rates-math.ts";
import { buildPriceAskedDraft, buildSinAcuseNote } from "../../lib/agente-bandeja-math.ts";
import { doc, reading as modelReading } from "./lectura/fixtures.ts";
import type { ReadDocumentRaw } from "../../lib/lectura/schema.ts";
import { memoryStore, newId } from "./lectura-constructor/fakes.ts";

const url = (n: string) => `https://x.public.blob.vercel-storage.com/${n}`;
const ref = (name: string): SourceRef => ({ name, url: url(name), mimeType: "application/pdf" });
const bytesOf = (r: SourceRef) => new TextEncoder().encode(r.url);
const sha = (r: SourceRef) => createHash("sha256").update(bytesOf(r)).digest("hex");
const meter = { attempts: 1, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, usages: [], cost: null, ms: 5, servedBy: ["m"] };

function okReading(refs: SourceRef[], docs: ReadDocumentRaw[]): Reading {
  const batch = { files: refs.map((r, i) => ({ index: i + 1, name: r.name, sha256: sha(r), pageCount: 1 })), duplicateFiles: [], skipped: [], pages: [], requestBytes: 8 };
  return {
    status: "ok", batch, reading: modelReading(docs),
    documents: docs.map((d) => ({ ...d, pageCount: d.parts.length, words: 200, wordsBasis: "exact" })),
    assessment: { clean: true, reasons: [] }, ...meter,
  } as never;
}

const rate = (): TarifaAprobada => ({
  status: "APPROVED", unit: "doc", costCents: 3000, clientCents: null, wordsRef: 200, docType: "birth_certificate", apostille: false,
  miembroId: "m-vanessa", miembroNombre: "Vanessa Bech", plazoDias: 2,
});

function harness(docs: ReadDocumentRaw[], o: { tarifa?: TarifaAprobada | null; pedir?: (p: PedidoPrecio) => PedidoResultado; riesgo?: Map<string, string> } = {}) {
  const mem = memoryStore();
  const pedidos: PedidoPrecio[] = [];
  const avisos: string[] = [];
  const alarmas: string[] = [];
  const muestras: Muestra[][] = [];
  let n = 0;
  const deps: PresupuestarDeps = {
    leer: async (input) => {
      const r = await startReading(
        { store: mem.store, listFiles: async () => input.archivos, download: async (x) => bytesOf(x), read: async () => okReading(input.archivos, docs), now: () => new Date(), newId },
        { source: { casoId: input.casoId, sessionKey: input.sessionKey, quoteId: null }, targetLang: null, sourceLang: null, notes: input.notas, reread: false, by: "test" }
      );
      if (r.kind !== "done") return { ok: false, motivo: r.kind };
      return { ok: true, lectura: (await mem.store.get(r.loteId))! };
    },
    borrador: async () => ({ quoteId: `q${++n}`, quoteNumber: `2026-000${n}`, netEur: 40, totalEur: 48.4 }),
    enlazar: async () => {},
    aviso: async (t) => void avisos.push(t),
    tarifa: async () => o.tarifa ?? null,
    riesgo: async () => o.riesgo ?? new Map(),
    pedirPrecio: async (_input, p) => (pedidos.push(p), (o.pedir ?? (() => ({ ok: true, ref: "LEAD-VITOR00001", nombres: ["Cristina Aguilera Viladés"], repetido: false })))(p)),
    alarma: async (t) => void alarmas.push(t),
    muestras: async (_b, m) => void muestras.push(m),
  };
  return { deps, pedidos, avisos, alarmas, muestras };
}

const input = (archivos: SourceRef[]): PresupuestarInput => ({
  casoId: "cmx7mhdbu000ml907m23pywm8", sessionKey: "exp:VITOR", archivos, origen: "bandeja-email", quien: "Vitor Lemos", expedienteRef: "VITOR",
  contacto: { email: "vitor@example.com", phone: null, name: "Vitor Lemos" }, locale: "es", notas: "Bom dia, preciso de tradução juramentada de 5 documentos", receivedAt: Date.now(),
});
const pt = (i: number) => doc(`D${i}`, [[i, 1]], { sourceLang: "pt", typeLabelEs: "Certidão de nascimento" });
const cincoPt = [1, 2, 3, 4, 5].map(pt);
const cincoRefs = [1, 2, 3, 4, 5].map((i) => ref(`vitor-${i}.pdf`));

test("caso Vitor (PT>ES, 5 docs, sin tarifa): se pide precio a lavori y solo entonces hay acuse «pedimos precio»", async () => {
  const h = harness(cincoPt);
  const r = await presupuestarCaso(h.deps, input(cincoRefs));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.deepEqual(r.pares.map((p) => [p.par, p.estado]), [["PT>ES", "solicitud"]]);
  assert.equal(h.pedidos.length, 1);
  const [p] = h.pedidos;
  assert.equal(p.par, "PT>ES");
  assert.deepEqual(p.docs.map((d) => d.url), cincoRefs.map((x) => x.url));
  assert.ok(p.docs.every((d) => d.name === "Certidão de nascimento"), "nombre neutro del documento, nunca el del archivo");
  assert.equal(p.words, 1000);
  assert.deepEqual(Object.keys(p).sort(), ["docs", "par", "sourceLang", "targetLang", "words"], "a ciegas: ni cifra nuestra ni especificaciones");
  assert.equal(h.alarmas.length, 0);
  assert.match(h.avisos[0], /precio pedido a lavori PT>ES LEAD-VITOR00001/);
  assert.equal(acuseSinPrecio(carrilSinTarifa("pt", "es"), { ok: true }), "precio_pedido");
});

test("caso Vitor con la solicitud fallida: sin acuse, alarma a Juan y ningún aviso de «pedido»", async () => {
  const h = harness(cincoPt, { pedir: () => ({ ok: false, error: "lavori 502" }) });
  const r = await presupuestarCaso(h.deps, input(cincoRefs));
  assert.equal(r.kind === "leido" && r.pares[0].estado, "sin_solicitud");
  assert.equal(h.alarmas.length, 1);
  assert.match(h.alarmas[0], /PT>ES sin presupuesto y SIN solicitud a lavori.*lavori 502.*NO tiene acuse/);
  assert.equal(h.avisos.length, 0);
  assert.equal(acuseSinPrecio(carrilSinTarifa("pt", "es"), { ok: false }), "sin_acuse");
  assert.equal(acuseSinPrecio(carrilSinTarifa("pt", "es"), null), "sin_acuse", "el camino viejo sin solicitud nunca acusa «lo estamos revisando»");
});

test("acuse «lo estamos revisando» solo cuando el precio es de Juan (francés) o el idioma no se ha leído", () => {
  assert.equal(acuseSinPrecio(carrilSinTarifa("fr", "es"), null), "revisando");
  assert.equal(acuseSinPrecio(carrilSinTarifa("es", "fr"), null), "revisando");
  assert.equal(acuseSinPrecio(carrilSinTarifa(null, "es"), null), "revisando");
  assert.equal(acuseSinPrecio(carrilSinTarifa("unknown", "es"), null), "revisando");
  assert.deepEqual(carrilSinTarifa("es", "pt"), { kind: "lavori", par: "ES>PT" });
});

test("par con tarifa aprobada: borrador, muestra auto_quote por documento y sin solicitud", async () => {
  const h = harness([doc("D1", [[1, 1]], { sourceLang: "en", typeLabelEs: "Acta de nacimiento" })], { tarifa: rate() });
  // Un documento leído y el cliente habla de 5: eso frena (dudasDeParticion); aquí el mensaje cuadra.
  const r = await presupuestarCaso(h.deps, { ...input([ref("en.pdf")]), notas: "Bom dia, preciso de tradução juramentada" });
  assert.equal(r.kind === "leido" && r.pares[0].estado, "borrador");
  assert.equal(h.pedidos.length, 0);
  assert.equal(h.muestras.length, 1);
  assert.equal(h.muestras[0][0].clave.lang, "en");
  assert.equal(h.muestras[0][0].precio.costCents, 3000);
});

test("par con tarifa aprobada y duda de partición: borrador marcado, SIN solicitud a lavori por esa duda y sin muestra para el tarifario", async () => {
  const h = harness([doc("D1", [[1, 1]], { sourceLang: "en", typeLabelEs: "Acta de nacimiento" })], { tarifa: rate() });
  const payloads: unknown[] = [];
  const deps: PresupuestarDeps = { ...h.deps, borrador: async (i, payload, t) => (payloads.push([payload, t]), h.deps.borrador(i, payload, t)) };
  const r = await presupuestarCaso(deps, { ...input([ref("en.pdf")]), notas: "I have three certificates to translate" });
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  const [par] = r.pares;
  assert.equal(par.estado, "borrador");
  assert.equal(par.estado === "borrador" && par.porVerificar, 1);
  assert.equal(h.pedidos.length, 0, "la duda de partición no pide precio a lavori");
  assert.equal(h.muestras.length, 0, "partición sin verificar: no alimenta el tarifario");
  const [[payload, tarifario]] = payloads as [{ lines: { verify?: string[] }[] }, unknown][];
  assert.match(payload.lines[0].verify![0], /habla de 3/);
  assert.ok(tarifario, "el borrador conserva jurado, plazo y margen del tarifario");
  assert.match(h.avisos[0], /1 POR VERIFICAR/);
});

test("par SIN tarifa y con duda de partición: se pide precio a lavori porque falta tarifa (como siempre)", async () => {
  const h = harness([doc("D1", [[1, 1]], { sourceLang: "en", typeLabelEs: "Acta de nacimiento" })]);
  const r = await presupuestarCaso(h.deps, { ...input([ref("en.pdf")]), notas: "I have three certificates to translate" });
  assert.equal(r.kind === "leido" && r.pares[0].estado, "solicitud");
  assert.match(r.kind === "leido" && "detalle" in r.pares[0] ? r.pares[0].detalle : "", /sin tarifa/);
  assert.doesNotMatch(r.kind === "leido" && "detalle" in r.pares[0] ? r.pares[0].detalle : "", /habla de 3/);
});

test("riesgo de conteo en el análisis del archivo: no se tarifica aunque haya tarifa; se pide precio al jurado", async () => {
  const h = harness([doc("D1", [[1, 1]], { sourceLang: "en", typeLabelEs: "Nómina" })], { tarifa: rate(), riesgo: new Map([[url("en.pdf"), "fiscal_financial"]]) });
  const r = await presupuestarCaso(h.deps, input([ref("en.pdf")]));
  assert.equal(r.kind === "leido" && r.pares[0].estado, "solicitud");
  assert.match(r.kind === "leido" && "detalle" in r.pares[0] ? r.pares[0].detalle : "", /riesgo de conteo\/precio \(fiscal_financial\)/);
  assert.equal(h.muestras.length, 0);
});

test("FR>ES sin borrador nunca sale a lavori", async () => {
  const h = harness([doc("D1", [[1, 1]], { sourceLang: "fr", type: "other", typeLabelEs: "Documento" })]);
  h.deps.borrador = async () => ({ error: "precio a mano" });
  const r = await presupuestarCaso(h.deps, input([ref("fr.pdf")]));
  assert.equal(r.kind === "leido" && r.pares[0].estado, "a_mano");
  assert.equal(h.pedidos.length, 0);
});

test("textos de la bandeja: el acuse con solicitud no promete plazo ni cifra; la nota sin solicitud no es un acuse", () => {
  const t = buildPriceAskedDraft({ lang: "es", name: "Vitor", askDeadline: true });
  assert.match(t, /Ya los tiene nuestro traductor jurado/);
  assert.doesNotMatch(t, /revisando|hoy o mañana|€/);
  assert.match(buildSinAcuseNote("PT>ES: sin tarifa"), /^\[NOTA INTERNA — NO ENVIAR\]/);
});

test("PUERTA_LECTURA: off por defecto", () => {
  assert.equal(puertaLecturaModo(undefined), "off");
  assert.equal(puertaLecturaModo("sombra"), "off");
  assert.equal(puertaLecturaModo("shadow"), "shadow");
  assert.equal(puertaLecturaModo(" ON "), "on");
});

test("motivosDeRiesgo: el price_risk guardado y el re-evaluado, como el gate de autoQuoteFromPuertaSession", async () => {
  const { motivosDeRiesgo } = await import("../../lib/ai/price-risk.ts");
  assert.deepEqual(motivosDeRiesgo(null), []);
  assert.deepEqual(motivosDeRiesgo({ price_risk: { risky: true, reasons: [] }, document_metrics: { pages: 1, estimated_words: 200 } }), ["detectado al re-evaluar"]);
  assert.deepEqual(motivosDeRiesgo({ document_type: { specific_type: "payslip" }, document_metrics: { pages: 1, estimated_words: 200 } }), ["fiscal_financial"]);
  assert.deepEqual(motivosDeRiesgo({ document_type: { specific_type: "birth_certificate" }, document_metrics: { pages: 1, estimated_words: 200 } }), []);
});

test("idioma sin jurado (chino, ruso) no pide precio a lavori", () => {
  assert.deepEqual(carrilSinTarifa("zh", "es"), { kind: "sin_jurado" });
  assert.deepEqual(carrilSinTarifa("es", "ru"), { kind: "sin_jurado" });
  assert.equal(acuseSinPrecio(carrilSinTarifa("zh", "es"), null), "revisando");
});
