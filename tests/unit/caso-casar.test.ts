import test from "node:test";
import assert from "node:assert/strict";
import { REPOSO_MIN, decidirCasado, nombresCasan, preguntaCasado, reposado, tokensNombre, type Contacto } from "../../lib/caso/casar.ts";
import { selectLeadSla, type SlaDoc, type SlaInbound, type SlaLead, type SlaQuote } from "../../lib/lead-sla-core.ts";
import { tarjetasDeLeads } from "../../lib/mesa/montones.ts";

const at = (hhmm: string, dia = "2026-12-07") => new Date(`${dia}T${hhmm}:00Z`);
const c = (id: string, over: Partial<Contacto>): Contacto => ({
  id: `caso:${id}`, tipo: "caso", canal: "web", nombre: null, emails: [], phones: [], hashes: [], pares: [], desde: at("15:05"), hasta: at("15:05"),
  negocio: false, agencia: false, abierto: true, etiqueta: id, href: `/zona-traductor/caso/${id}`, ...over,
});

const PDF = "e19ec41c0d83a2b04943c8401b0c1c30f636307a6d4749b76448ae109e96f561";
const web = c("web", { nombre: "Catalin", emails: ["catalin@clwork.space"], hashes: [PDF], pares: ["DE>ES"], hasta: at("17:39"), negocio: true, etiqueta: "2026-00462 · Catalin" });
const wa = c("wa", { canal: "whatsapp", nombre: "~Catalin Marin", phones: ["510863370"], hashes: [PDF], pares: ["DE>ES"], desde: at("15:07"), hasta: at("15:07") });

test("nombres: sin «~», tildes ni mayúsculas; nombre solo casa con nombre y apellido", () => {
  assert.deepEqual(tokensNombre("~Catalin Marín"), ["catalin", "marin"]);
  assert.equal(nombresCasan("~Catalin Marin", "Catalin"), true);
  assert.equal(nombresCasan("MARÍA López", "maria lopez garcía"), true);
  assert.equal(nombresCasan("María García", "María López"), false);
  assert.equal(nombresCasan("Al", "Al"), false);
  assert.equal(nombresCasan("🙂", "Catalin"), false);
});

test("Catalin: WhatsApp y puerta web con el mismo PDF se casan solos, hacia el caso con presupuesto", () => {
  const r = decidirCasado(wa, [web, wa]);
  assert.equal(r.accion, "casar");
  assert.ok(r.accion === "casar" && r.con.id === "caso:web" && r.senales.includes("documento"));
  assert.equal(decidirCasado(web, [web, wa]).accion, "nada", "el que tiene presupuesto nunca se absorbe");
});

test("Catalin sin documento: nombre + mismo par + 2 min, candidato único → casa; sin par → pregunta", () => {
  const waTexto = { ...wa, hashes: [] };
  const r = decidirCasado(waTexto, [web, waTexto]);
  assert.ok(r.accion === "casar" && r.senales[0] === "nombre");
  const sinPar = decidirCasado({ ...waTexto, pares: [] }, [web]);
  assert.ok(sinPar.accion === "dudoso" && sinPar.posibles[0].id === "caso:web");
  assert.equal(preguntaCasado(sinPar.accion === "dudoso" ? sinPar.posibles : []), "¿Es el mismo que 2026-00462 · Catalin?");
  assert.equal(decidirCasado({ ...waTexto, pares: ["EN>ES"] }, [web]).accion, "dudoso", "otro par: no casa");
  assert.equal(decidirCasado({ ...waTexto, desde: at("19:30"), hasta: at("19:30") }, [web]).accion, "dudoso", "más de 2 h: no casa por nombre");
});

test("dos «María» distintas el mismo día no se casan", () => {
  const maria = c("wa-maria", { canal: "whatsapp", nombre: "María", phones: ["600111222"], pares: ["FR>ES"], desde: at("10:00"), hasta: at("10:00") });
  const lopez = c("lopez", { nombre: "María López", emails: ["mlopez@x.com"], pares: ["FR>ES"], desde: at("09:30"), hasta: at("09:30"), negocio: true });
  const ruiz = c("ruiz", { nombre: "María Ruiz", emails: ["mruiz@x.com"], pares: ["FR>ES"], desde: at("10:40"), hasta: at("10:40"), negocio: true });
  const r = decidirCasado(maria, [lopez, ruiz, maria]);
  assert.ok(r.accion === "dudoso" && r.posibles.length === 2);
  // Con apellido distinto, o con otro teléfono conocido, ni siquiera se pregunta.
  assert.equal(decidirCasado({ ...maria, nombre: "María García" }, [lopez, ruiz]).accion, "nada");
  assert.equal(decidirCasado(maria, [{ ...lopez, phones: ["699000111"] }]).accion, "nada");
  // Una sola María pero de otro idioma: pregunta, no casa.
  assert.equal(decidirCasado(maria, [{ ...lopez, pares: ["EN>ES"] }]).accion, "dudoso");
});

test("teléfono o email bastan; documentos distintos, agencia o dos presupuestos → no casa sola", () => {
  const msg: Contacto = { ...c("x", {}), id: "mensajes:34600111222@whatsapp.local", tipo: "mensajes", canal: "whatsapp", phones: ["600111222"], desde: at("16:00"), hasta: at("16:00") };
  const caso = c("tel", { phones: ["600111222"], emails: ["a@x.com"], hashes: ["h1"], negocio: true });
  const r = decidirCasado(msg, [caso]);
  assert.ok(r.accion === "casar" && r.senales[0] === "telefono");
  assert.equal(decidirCasado({ ...msg, hashes: ["h2"] }, [caso]).accion, "dudoso", "otro documento = quizá otro encargo");
  assert.equal(decidirCasado(msg, [{ ...caso, agencia: true }]).accion, "dudoso");
  assert.equal(decidirCasado(msg, [caso, c("tel2", { phones: ["600111222"], negocio: true })]).accion, "dudoso", "varios candidatos");
  assert.equal(decidirCasado({ ...msg, canal: "web" }, [caso]).accion, "nada", "mismo canal: lo decide el resolver");
  assert.equal(decidirCasado({ ...msg, desde: at("16:00", "2026-12-10"), hasta: at("16:00", "2026-12-10") }, [caso]).accion, "nada", "fuera de 48 h");
  const email: Contacto = { ...msg, id: "mensajes:a@x.com", canal: "email", phones: [], emails: ["a@x.com"] };
  assert.equal(decidirCasado(email, [caso]).accion, "casar");
});

test("lead-sla: el WhatsApp casado (mismo caso que un presupuesto enviado o pagado) deja de ser lead", () => {
  const now = at("18:30");
  const inbound: SlaInbound = { fromEmail: "4915510863370@whatsapp.local", fromName: "~Catalin Marin", fromPhone: "+4915510863370", subject: "Dear Sir", receivedAt: at("15:07"), status: "DRAFTED", quoteId: null, repliedAt: null, channel: "WHATSAPP", casoId: "WEB" };
  const expDoc: SlaDoc = { clientEmail: "4915510863370@whatsapp.local", clientName: "~Catalin Marin", clientPhone: "+4915510863370", sessionToken: "exp:EXP-ZJ87WF", fileHash: PDF, fileName: "a.pdf", sourceLanguage: "de", targetLanguage: "es", estimatedWords: null, quoteAmount: null, createdAt: at("15:07"), casoId: "WEB" };
  const quote: SlaQuote = { id: "Q462", email: "catalin@clwork.space", phone: null, expRef: null, sentAt: at("15:10"), createdAt: at("15:10"), casoId: "WEB" };
  const paid = { clientEmail: "catalin@clwork.space", clientPhone: null, clientName: "Catalin", paidAt: at("17:39"), casoId: "WEB" };
  const base = { now, solicitudes: [], hashesOfQuote: new Map<string, string[]>() };
  assert.equal(selectLeadSla({ ...base, docs: [expDoc], inbound: [inbound], quotes: [quote], paidOrders: [paid] }).length, 0);
  assert.equal(selectLeadSla({ ...base, docs: [expDoc], inbound: [inbound], quotes: [quote], paidOrders: [] }).length, 0);
  const sinCasar = (x: { casoId?: string | null }) => ({ ...x, casoId: "WA" });
  assert.equal(selectLeadSla({ ...base, docs: [sinCasar(expDoc) as SlaDoc], inbound: [sinCasar(inbound) as SlaInbound], quotes: [quote], paidOrders: [paid] }).length, 1, "sin casar seguía avisando");
});

test("Mesa: el lead dudoso lleva la pregunta en la tarjeta", () => {
  const lead = { root: "p:600111222", keyBase: "p:600111222", altBases: [], name: "María", email: null, phone: "+34600111222", pairs: [], motor: null, firstAt: at("10:00"), minutes: 90, stage: 1, hasDraft: false, noPresupuestable: null, via: ["whatsapp"], links: ["https://www.traduccionesjuradas.net/admin/inbox"], deadline: null, urgent: false, quizas: { texto: "¿Es el mismo que 2026-00470 · María López?", enlaces: [] } } as SlaLead;
  assert.equal(tarjetasDeLeads([lead], [], at("11:30"))[0].detalle, "¿Es el mismo que 2026-00470 · María López?");
});

test("casado: un caso con actividad reciente no se absorbe todavía (lectura o presupuesto en marcha)", () => {
  const ahora = new Date("2026-12-07T18:00:00Z");
  assert.equal(reposado(new Date(ahora.getTime() - 60e3), ahora), false);
  assert.equal(reposado(new Date(ahora.getTime() - REPOSO_MIN * 6e4), ahora), true);
});
