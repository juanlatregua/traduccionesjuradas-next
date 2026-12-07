import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { startReading, type SourceRef } from "../../lib/lectura-constructor/run.ts";
import type { Reading } from "../../lib/lectura/index.ts";
import type { QuotePayload } from "../../lib/lectura-constructor/lines.ts";
import { buildLines } from "../../lib/lectura-constructor/lines.ts";
import {
  bandejaLecturaModo,
  conSombra,
  leerCaso,
  presupuestarCaso,
  type PresupuestarDeps,
  type PresupuestarInput,
} from "../../lib/caso/presupuestar.ts";
import { doc, reading as modelReading } from "./lectura/fixtures.ts";
import type { ReadDocumentRaw } from "../../lib/lectura/schema.ts";
import { memoryStore, newId, working } from "./lectura-constructor/fakes.ts";

const url = (n: string) => `https://x.public.blob.vercel-storage.com/${n}`;
const ref = (name: string): SourceRef => ({ name, url: url(name), mimeType: name.endsWith(".pdf") ? "application/pdf" : "image/jpeg" });
const bytesOf = (r: SourceRef) => new TextEncoder().encode(r.url);
const sha = (r: SourceRef) => createHash("sha256").update(bytesOf(r)).digest("hex");
const meter = { attempts: 1, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }, usages: [], cost: null, ms: 5, servedBy: ["m"] };

function okReading(refs: SourceRef[], docs: ReadDocumentRaw[], pages: number[]): Reading {
  const batch = { files: refs.map((r, i) => ({ index: i + 1, name: r.name, sha256: sha(r), pageCount: pages[i] ?? 1 })), duplicateFiles: [], skipped: [], pages: [], requestBytes: 8 };
  return {
    status: "ok", batch, reading: modelReading(docs),
    documents: docs.map((d) => ({ ...d, pageCount: d.parts.length, words: 200, wordsBasis: "exact" })),
    assessment: { clean: true, reasons: [] }, ...meter,
  } as never;
}

/** El lector único de verdad (startReading) con readBatch simulado. */
function harness(reading: (refs: SourceRef[]) => Reading, vivos: Set<string> = new Set()) {
  const mem = memoryStore();
  const calls: { casoId: string; payload: QuotePayload }[] = [];
  const avisos: string[] = [];
  let reads = 0;
  const deps: PresupuestarDeps = {
    leer: async (input) => {
      const r = await startReading(
        { store: mem.store, listFiles: async () => input.archivos, download: async (x) => bytesOf(x), read: async () => (reads++, reading(input.archivos)), now: () => new Date(), newId },
        { source: { casoId: input.casoId, sessionKey: input.sessionKey, quoteId: null }, targetLang: null, sourceLang: null, notes: input.notas, reread: false, by: "test" }
      );
      if (r.kind !== "done") return { ok: false, motivo: r.kind };
      return { ok: true, lectura: (await mem.store.get(r.loteId))! };
    },
    borrador: async (input, payload) => {
      calls.push({ casoId: input.casoId, payload });
      const par = `${payload.sourceLang}>${payload.targetLang}`.toUpperCase();
      if (vivos.has(par)) return { skip: `el caso ya tiene el presupuesto 2026-0099` };
      vivos.add(par);
      return { quoteId: `q${calls.length}`, quoteNumber: `2026-000${calls.length}`, netEur: 0, totalEur: 0 };
    },
    enlazar: async (lectura, b) => {
      await mem.store.confirm(lectura.lote.id, "test", {}, lectura.lote.updatedAt);
      await mem.store.linkQuote(lectura.lote.id, b.quoteId);
    },
    aviso: async (t) => void avisos.push(t),
  };
  return { deps, calls, avisos, mem, reads: () => reads };
}

const input = (archivos: SourceRef[]): PresupuestarInput => ({
  casoId: "c1", sessionKey: "exp:E1", archivos, origen: "bandeja-email", quien: "Julen", expedienteRef: "E1",
  contacto: { email: "j@x.es", phone: null, name: "Julen" }, locale: "es", notas: null, receivedAt: Date.now(),
});

const cert = (id: string, parts: [number, number][], extra: Partial<ReadDocumentRaw> = {}) =>
  doc(id, parts, { type: "birth_certificate", typeLabelEs: "Acta de nacimiento", ...extra });

test("BANDEJA_LECTURA: on por defecto; el camino viejo solo con off o shadow escritos", () => {
  assert.equal(bandejaLecturaModo(undefined), "on");
  assert.equal(bandejaLecturaModo("ON"), "on");
  assert.equal(bandejaLecturaModo(" shadow "), "shadow");
  assert.equal(bandejaLecturaModo("si"), "on");
  assert.equal(bandejaLecturaModo(" OFF "), "off");
});

test("shadow: el resultado viejo sale intacto, se registra el evento y no se crea nada", async () => {
  const files = [ref("a.pdf")];
  const h = harness((r) => okReading(r, [cert("D1", [[1, 1]])], [1]));
  const eventos: Record<string, unknown>[] = [];
  const viejo = { id: "in1", result: "drafted", detail: "2026-0007: borrador" };
  const out = await conSombra(async () => viejo, {
    hayTiempo: () => true,
    leer: () => leerCaso(h.deps, input(files)),
    resumenViejo: async (o) => ({ totalEur: 36.3, lineas: [{ descripcion: "Acta", eur: 30 }], detalle: o.detail }),
    evento: async (p) => void eventos.push(p),
  });
  assert.equal(out, viejo);
  assert.equal(eventos.length, 1);
  const nuevo = eventos[0].nuevo as { pares: { par: string; totalEur: number; lineas: unknown[] }[] };
  assert.equal((eventos[0].viejo as { totalEur: number }).totalEur, 36.3);
  assert.deepEqual(nuevo.pares.map((p) => [p.par, p.totalEur, p.lineas.length]), [["FR>ES", 30, 1]]);
  assert.equal(h.calls.length, 0, "la sombra no crea presupuesto");
  assert.equal(h.avisos.length, 0);
});

test("shadow: si la lectura revienta, el resultado viejo sale igual", async () => {
  const viejo = { result: "sent" };
  const out = await conSombra(async () => viejo, {
    hayTiempo: () => true,
    leer: async () => { throw new Error("boom"); },
    resumenViejo: async () => ({ totalEur: null, lineas: [], detalle: "" }),
    evento: async () => { throw new Error("no debe llegar"); },
  });
  assert.equal(out, viejo);
});

test("on, lote tipo Julen (2 PDF + 3 fotos FR, mismo tipo): un solo borrador FR anclado al caso", async () => {
  const files = [ref("a1.pdf"), ref("a2.pdf"), ref("f1.jpg"), ref("f2.jpg"), ref("f3.jpg")];
  const h = harness((r) => okReading(r, [cert("D1", [[1, 1]]), cert("D2", [[2, 1]]), cert("D3", [[3, 1], [4, 1], [5, 1]])], [1, 1, 1, 1, 1]));
  const r = await presupuestarCaso(h.deps, input(files));
  assert.equal(r.kind, "leido");
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].casoId, "c1");
  assert.equal(h.calls[0].payload.sourceLang, "fr");
  assert.equal(h.calls[0].payload.targetLang, "es");
  assert.equal(h.calls[0].payload.lines.length, 3);
  assert.equal(h.reads(), 1, "una sola lectura de todo el lote");
  assert.equal(h.avisos.length, 1);
  assert.match(h.avisos[0], /borrador/);
  const lote = [...h.mem.rows.values()][0].lote;
  assert.equal(lote.casoId, "c1");
  assert.equal(lote.quoteId, "q1", "el lote queda atado al presupuesto");
});

test("on, PDF mezclado con 2 documentos FR: un borrador con una línea por documento (ya no va a mano)", async () => {
  const files = [ref("mezcla.pdf")];
  const h = harness((r) => okReading(r, [cert("D1", [[1, 1]]), cert("D2", [[1, 2], [1, 3]], { type: "degree", typeLabelEs: "Título" })], [3]));
  await presupuestarCaso(h.deps, input(files));
  assert.equal(h.calls.length, 1);
  const lines = h.calls[0].payload.lines;
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map((l) => [l.sourceFileUrl, l.pageStart, l.pageEnd]), [[url("mezcla.pdf"), 1, 1], [url("mezcla.pdf"), 2, 3]]);
});

test("on, dos pares (fr>es con presupuesto vivo y en>es): no se crea otro FR>ES y EN>ES va a mano", async () => {
  const files = [ref("fr.pdf"), ref("en.pdf")];
  const h = harness((r) => okReading(r, [cert("D1", [[1, 1]]), cert("D2", [[2, 1]], { sourceLang: "en" })], [1, 1]), new Set(["FR>ES"]));
  const r = await presupuestarCaso(h.deps, input(files));
  assert.equal(r.kind, "leido");
  if (r.kind !== "leido") return;
  assert.deepEqual(r.pares.map((p) => [p.par, p.estado]), [["FR>ES", "vivo"], ["EN>ES", "a_mano"]]);
  assert.equal(h.calls.length, 1, "solo se intenta el par con tarifa, y la guarda lo para");
  assert.equal(h.avisos.length, 0, "sin borrador el aviso lo da la bandeja (uno solo)");
});

test("on, dos pasadas sobre el mismo email: la segunda no duplica", async () => {
  const files = [ref("a.pdf")];
  const h = harness((r) => okReading(r, [cert("D1", [[1, 1]])], [1]));
  await presupuestarCaso(h.deps, input(files));
  const r2 = await presupuestarCaso(h.deps, input(files));
  assert.equal(r2.kind, "sin_lectura", "el lote ya está confirmado y atado");
  assert.equal(h.calls.length, 1);
});

test("on nunca envía: la función no tiene envío y el alta es send:false", () => {
  const src = readFileSync(new URL("../../lib/caso/presupuestar-server.ts", import.meta.url), "utf8");
  assert.match(src, /send: false/);
  assert.doesNotMatch(src, /finalizeAndSendQuote|send: true/);
  const core = readFileSync(new URL("../../lib/caso/presupuestar.ts", import.meta.url), "utf8");
  assert.doesNotMatch(core, /finalizeAndSendQuote|send\(/);
});

test("contratos FR (regla 4-dic) solo en la función del caso: 30/40 €; el constructor sigue por palabra", () => {
  const c1 = working("C1", [[1, 1]], { type: "contract", category: "legal", typeLabelEs: "Contrato" });
  const c2 = working("C2", [[1, 1], [1, 2]], { type: "contract", category: "legal", typeLabelEs: "Contrato" });
  const files = [{ position: 1, name: "c.pdf", url: url("c.pdf"), pageCount: 2 }];
  assert.deepEqual(buildLines([c1], files, "es", { contractBand: true }).lines.map((l) => l.unitPriceCents), [3000]);
  assert.deepEqual(buildLines([c2], files, "es", { contractBand: true }).lines.map((l) => l.unitPriceCents), [4000]);
  assert.notEqual(buildLines([c1], files, "es").lines[0]?.unitPriceCents, 3000);
});
