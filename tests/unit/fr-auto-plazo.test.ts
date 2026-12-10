import test from "node:test";
import assert from "node:assert/strict";
import { addFrBusinessHours, frAutoCapReason, frDeliveryTerm, frDueDate, frLoteReason, frPlazoHorasOn, frShortDueDate, FR_DELIVERY_TERM, isFrHoursTerm, LOTE_GRANDE, madridDayStart, totalPages } from "../../lib/plazo-presupuesto.ts";
import { parseDeliveryTerm } from "../../lib/delivery-term.ts";
import { casoFrAutoDecision, localizeTerm, WHATSAPP_SIEMPRE_BORRADOR, type CasoFrAutoInput } from "../../lib/agente-bandeja-math.ts";
import { runFrAuto, frAutoReviewReasons, type FrAutoIO } from "../../lib/entrada/fr-auto.ts";
import type { EntradaRow } from "../../lib/entrada/store.ts";
import { sessionKeyOf } from "../../lib/entrada/store.ts";
import { working } from "./lectura-constructor/fakes.ts";

// Diciembre: Madrid = UTC+1.
const lun10 = new Date("2026-12-14T09:00:00Z");
const lun16 = new Date("2026-12-14T15:00:00Z");
const vie18 = new Date("2026-12-18T17:00:00Z");
const sab = new Date("2026-12-19T11:00:00Z");
const corto = { docPages: [2] };
const H = "si lo confirmas hoy, 3-4 horas desde el pago";
const M = "si lo confirmas hoy, mañana antes de las 13:00";
const L = "si lo confirmas hoy, el lunes antes de las 13:00";

test("frDeliveryTerm: L-V 9-15 con 1-2 hojas en total → 3-4 horas", () => {
  assert.equal(frDeliveryTerm(lun10, corto), H);
  assert.equal(frDeliveryTerm(new Date("2026-12-14T08:00:00Z"), { docPages: [1, 1] }), H);
});

test("frDeliveryTerm: tarde, noche, viernes, fin de semana y festivo → siguiente día hábil antes de las 13:00", () => {
  assert.equal(frDeliveryTerm(lun16, corto), M);
  assert.equal(frDeliveryTerm(new Date("2026-12-15T07:30:00Z"), corto), M);
  assert.equal(frDeliveryTerm(vie18, corto), L);
  assert.equal(frDeliveryTerm(sab, corto), L);
  assert.equal(frDeliveryTerm(new Date("2026-12-20T11:00:00Z"), corto), M);
  assert.equal(frDeliveryTerm(new Date("2026-12-24T16:00:00Z"), { ...corto, holidays: new Set(["2026-12-25"]) }), L);
  assert.equal(frDeliveryTerm(new Date("2026-12-25T10:00:00Z"), { ...corto, holidays: new Set(["2026-12-25"]) }), L);
});

test("frDeliveryTerm: más de 2 hojas EN TOTAL, páginas sin saber o FR_PLAZO_HORAS=off → 1 día hábil", () => {
  assert.equal(frDeliveryTerm(lun10, { docPages: [3] }), FR_DELIVERY_TERM);
  assert.equal(frDeliveryTerm(lun10, { docPages: [2, 2, 2] }), FR_DELIVERY_TERM);
  assert.equal(frDeliveryTerm(lun10, { docPages: [1, 0] }), FR_DELIVERY_TERM);
  assert.equal(frDeliveryTerm(lun10, { docPages: null }), FR_DELIVERY_TERM);
  assert.equal(frDeliveryTerm(lun10, { docPages: [1], horas: false }), FR_DELIVERY_TERM);
  assert.ok(frPlazoHorasOn(undefined) && frPlazoHorasOn("on") && !frPlazoHorasOn("off") && !frPlazoHorasOn(" OFF "));
  assert.equal(totalPages([1, 2]), 3);
  assert.equal(totalPages([]), null);
});

test("lote para envío solo: ≤3 documentos, ≤6 hojas, cada uno ≤2 y conocido", () => {
  assert.equal(frLoteReason(Array(8).fill(2)), LOTE_GRANDE);
  assert.equal(frLoteReason([2, 2, 2]), null);
  assert.equal(frLoteReason([1, 1]), null);
  assert.equal(frLoteReason([3]), LOTE_GRANDE);
  assert.equal(frLoteReason([1, 0]), LOTE_GRANDE);
  assert.equal(frLoteReason([]), LOTE_GRANDE);
});

test("frDueDate: desde paidAt con la misma regla (no desde el texto congelado)", () => {
  assert.equal(frDueDate(lun10, 2)?.toISOString(), "2026-12-14T13:00:00.000Z");
  assert.equal(frDueDate(new Date("2026-12-18T14:30:00Z"), 1)?.toISOString(), "2026-12-21T12:00:00.000Z");
  assert.equal(frDueDate(new Date("2026-12-21T10:00:00Z"), 1)?.toISOString(), "2026-12-21T14:00:00.000Z");
  assert.equal(frDueDate(lun10, 3), null);
  assert.equal(frDueDate(lun10, null), null);
  assert.equal(addFrBusinessHours(new Date("2026-12-24T17:00:00Z"), 4, new Set(["2026-12-25"])).toISOString(), "2026-12-28T11:00:00.000Z");
});

test("frDueDate: semanas de cambio de hora (último domingo de marzo y de octubre)", () => {
  assert.equal(frDueDate(new Date("2027-03-26T14:30:00Z"), 1)?.toISOString(), "2027-03-29T11:00:00.000Z");
  assert.equal(addFrBusinessHours(new Date("2027-03-26T16:00:00Z"), 4).toISOString(), "2027-03-29T09:00:00.000Z");
  assert.equal(frDueDate(new Date("2027-03-29T08:00:00Z"), 2)?.toISOString(), "2027-03-29T12:00:00.000Z");
  assert.equal(frDueDate(new Date("2026-10-23T13:30:00Z"), 1)?.toISOString(), "2026-10-26T12:00:00.000Z");
  assert.equal(addFrBusinessHours(new Date("2026-10-23T15:00:00Z"), 4).toISOString(), "2026-10-26T10:00:00.000Z");
  assert.equal(frDueDate(new Date("2026-10-26T09:00:00Z"), 2)?.toISOString(), "2026-10-26T13:00:00.000Z");
});

test("frShortDueDate: solo textos exactos de frDeliveryTerm, solo fr-es/es-fr, con el interruptor", () => {
  const base = { term: L, sourceLang: "fr", targetLang: "es", lineQuantities: [1], paidAt: new Date("2026-12-21T10:00:00Z"), horasOn: true };
  assert.equal(frShortDueDate(base)?.toISOString(), "2026-12-21T14:00:00.000Z");
  assert.equal(frShortDueDate({ ...base, sourceLang: "es", targetLang: "fr" })?.toISOString(), "2026-12-21T14:00:00.000Z");
  assert.equal(frShortDueDate({ ...base, paidAt: new Date("2026-12-18T14:30:00Z") })?.toISOString(), "2026-12-21T12:00:00.000Z");
  assert.equal(frShortDueDate({ ...base, horasOn: false }), null);
  assert.equal(frShortDueDate({ ...base, sourceLang: "en" }), null);
  assert.equal(frShortDueDate({ ...base, term: "24-48 horas" }), null);
  assert.equal(frShortDueDate({ ...base, term: FR_DELIVERY_TERM }), null);
  assert.equal(frShortDueDate({ ...base, lineQuantities: [1, 2] }), null);
  assert.ok(isFrHoursTerm(H) && isFrHoursTerm(M) && isFrHoursTerm(L) && isFrHoursTerm("si lo confirmas hoy, el miércoles antes de las 13:00"));
  assert.ok(!isFrHoursTerm("3-4 horas desde el pago") && !isFrHoursTerm("24-48 horas") && !isFrHoursTerm("mañana antes de las 13:00"));
});

test("parseDeliveryTerm: «N horas» sigue sin fecha (como antes)", () => {
  assert.equal(parseDeliveryTerm("24-48 horas", lun10), null);
  assert.equal(parseDeliveryTerm(H, lun10), null);
  assert.equal(parseDeliveryTerm("1 día hábil desde el pago", lun10)?.getUTCDay(), 2);
});

test("localizeTerm: plazos nuevos en FR y EN; «N horas» ajeno sin tocar", () => {
  assert.equal(localizeTerm(H, "fr"), "si vous confirmez aujourd'hui, 3-4 heures à compter du paiement");
  assert.equal(localizeTerm(H, "en"), "if you confirm today, 3-4 hours from payment");
  assert.equal(localizeTerm(M, "fr"), "si vous confirmez aujourd'hui, demain avant 13 h");
  assert.equal(localizeTerm(L, "fr"), "si vous confirmez aujourd'hui, lundi avant 13 h");
  assert.equal(localizeTerm("si lo confirmas hoy, el miércoles antes de las 13:00", "en"), "if you confirm today, on Wednesday before 1:00 pm (Spain time)");
  assert.equal(localizeTerm(M, "es"), M);
  assert.equal(localizeTerm("24-48 horas", "en"), "24-48 horas");
});

test("cupo diario: 10 FR automáticos por día de Madrid", () => {
  assert.equal(frAutoCapReason(9), null);
  assert.match(frAutoCapReason(10) ?? "", /cupo diario de 10/);
  assert.equal(madridDayStart(new Date("2026-12-14T23:30:00Z")).toISOString(), "2026-12-14T23:00:00.000Z");
  assert.equal(madridDayStart(lun10).toISOString(), "2026-12-13T23:00:00.000Z");
});

const verde: CasoFrAutoInput = {
  frAuto: "on", mode: "fr", channel: "EMAIL", realEmail: true, documentos: 1,
  pares: [{ par: "FR>ES", estado: "borrador", porVerificar: 0, paginas: [2] }],
  review: [], decision: { action: "send" }, cap: null, timeLeftOk: true,
};
const motivo = (o: Partial<CasoFrAutoInput>) => {
  const r = casoFrAutoDecision({ ...verde, ...o });
  return r.action === "draft" ? r.reasons[0] : "send";
};

test("auto-envío del caso por email: todo en verde → send", () => {
  assert.equal(motivo({}), "send");
  assert.equal(motivo({ mode: "on" }), "send");
  assert.equal(motivo({ pares: [{ par: "FR>ES", estado: "borrador", paginas: [2, 2, 2] }] }), "send");
  assert.equal(frDeliveryTerm(lun10, { docPages: [2, 2, 2] }), FR_DELIVERY_TERM);
});

test("auto-envío del caso por email: cualquier freno → borrador", () => {
  assert.equal(motivo({ frAuto: "off" }), "AGENTE_BANDEJA_FR_AUTO=off");
  assert.equal(motivo({ channel: "WHATSAPP" }), WHATSAPP_SIEMPRE_BORRADOR);
  assert.match(motivo({ mode: "draft" }), /modo borrador/);
  assert.match(motivo({ pares: [{ par: "FR>ES", estado: "borrador", paginas: [1] }, { par: "EN>ES", estado: "solicitud" }] }), /no es solo FR>ES/);
  assert.match(motivo({ pares: [{ par: "ES>FR", estado: "borrador", paginas: [1] }] }), /no es solo FR>ES/);
  assert.match(motivo({ realEmail: false }), /email de cliente real/);
  assert.match(motivo({ documentos: 0 }), /sin documento/);
  assert.match(motivo({ pares: [{ par: "FR>ES", estado: "borrador", porVerificar: 1, paginas: [1] }] }), /por verificar/);
  assert.equal(motivo({ pares: [{ par: "FR>ES", estado: "borrador", paginas: Array(8).fill(2) }] }), LOTE_GRANDE);
  assert.equal(motivo({ pares: [{ par: "FR>ES", estado: "borrador", paginas: [3] }] }), LOTE_GRANDE);
  assert.equal(motivo({ pares: [{ par: "FR>ES", estado: "borrador", paginas: [] }] }), LOTE_GRANDE);
  assert.equal(motivo({ review: ["la lectura no está limpia"] }), "la lectura no está limpia");
  assert.equal(motivo({ decision: { action: "alert", reasons: ["margen"] } }), "margen");
  assert.match(motivo({ decision: null }), /sin evaluar/);
  assert.match(motivo({ cap: "cupo diario de 10 presupuestos FR automáticos alcanzado (10 hoy)" }), /cupo diario/);
  assert.match(motivo({ timeLeftOk: false }), /sin tiempo/);
});

const entrada = (o: Partial<EntradaRow> = {}) =>
  ({ id: "e1", casoId: "c1", email: "a@b.es", nombre: "Ana", phone9: null, lang: "es", urgency: "ASAP", emailVerifiedAt: new Date(), marketingConsentAt: new Date(), sourceLang: "fr", targetLang: "es", targetLangs: ["es"], ...o }) as EntradaRow;
const files = [{ position: 1, name: "acta.pdf", url: "https://x.public.blob.vercel-storage.com/acta.pdf", pageCount: 1 }];
const lote = { id: "L1", status: "ok", clean: true, reasons: [], targetLang: "es", sessionKey: sessionKeyOf("e1"), quoteId: null, updatedAt: new Date() };

test("puerta web: cupo diario lleno → borrador; páginas viajan al borrador; anverso/reverso no frena", async () => {
  const calls: string[] = [];
  let pages: number[] | undefined;
  const io: FrAutoIO = {
    mode: () => "fr",
    liveBlock: async () => null,
    claim: async () => true,
    createDraft: async (_e, _p, opts) => ((pages = opts.docPages), { quoteId: "q1", quoteNumber: "2026-0001", netEur: 30, totalEur: 36.3, decision: { action: "send" } }),
    link: async () => {},
    send: async () => void calls.push("send"),
    staff: async (t) => void calls.push(t),
    cap: async () => "cupo diario de 10 presupuestos FR automáticos alcanzado (10 hoy)",
  };
  const data = { lote: lote as never, files: files as never, documents: [working("D1", [[1, 1]])] };
  const r = await runFrAuto(io, entrada(), data);
  assert.equal(r.action, "drafted");
  assert.ok(!calls.includes("send") && calls.some((c) => c.includes("cupo diario")));
  assert.deepEqual(pages, [data.documents[0].pageCount]);
  const dosCaras = working("D1", [[1, 1]], {}, { reasons: [{ code: "two_sided", detail: "anverso y reverso" }] } as never);
  assert.deepEqual(frAutoReviewReasons({ ...data, documents: [dosCaras] }, 0), []);
  const muchos = Array.from({ length: 4 }, (_, i) => working(`D${i}`, [[1, 1]]));
  assert.ok(frAutoReviewReasons({ ...data, documents: muchos }, 0).includes(LOTE_GRANDE));
});
