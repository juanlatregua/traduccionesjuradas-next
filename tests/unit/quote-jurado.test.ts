import test from "node:test";
import assert from "node:assert/strict";
import { resolveJurado, juradoSentence, juradoTextLine, needsJuradoAlert, withJuradoLine, MAEC_LISTADO_URL } from "../../lib/quote-jurado.ts";
import { googleRatingLine } from "../../lib/google-rating.ts";
import { buildPayLinkEmail, renderPayLinkEmailHtml } from "../../lib/quote-messages.ts";
import { priceRequestAckText } from "../../lib/price-request-ack.ts";

const collabs = [
  { fullName: "Nielson Maycon DE SOUZA VILELA", swornNumber: "9001" },
  { fullName: "Morton Hansen", swornNumber: "11492" },
  { fullName: "Sin Número", swornNumber: null },
];

test("la fila manda: nombre y nº del presupuesto", () => {
  const j = resolveJurado({ translatorName: "Ana Ruiz", translatorMaec: "1234", sourceLang: "pt", targetLang: "es" }, collabs);
  assert.deepEqual(j, { name: "Ana Ruiz", maec: "1234", source: "quote", complete: true });
});

test("sin nº en la fila: colaborador por nombre, sin acentos ni mayúsculas", () => {
  const j = resolveJurado({ translatorName: "Nielson Maycon de Souza Vilela", sourceLang: "pt", targetLang: "es" }, collabs);
  assert.equal(j.maec, "9001");
  assert.equal(j.source, "collaborator");
});

test("sin nombre en la fila: el miembro de lavori y su nº de colaborador", () => {
  const j = resolveJurado({ lavoriMiembroNombre: "Morton Hansen", sourceLang: "de", targetLang: "es" }, collabs);
  assert.deepEqual(j, { name: "Morton Hansen", maec: "11492", source: "lavori", complete: true });
  const sinNum = resolveJurado({ lavoriMiembroNombre: "Cristina Aguilera Viladés", sourceLang: "pt", targetLang: "es" }, collabs);
  assert.deepEqual(sinNum, { name: "Cristina Aguilera Viladés", maec: null, source: "lavori", complete: false });
  assert.ok(needsJuradoAlert({ sourceLang: "pt", targetLang: "es" }, sinNum));
});

test("francés sin otro jurado: firma Juan 3850; fuera de francés nunca Juan", () => {
  const fr = resolveJurado({ sourceLang: "fr", targetLang: "es" });
  assert.deepEqual(fr, { name: "Juan Silva Moreno", maec: "3850", source: "casa", complete: true });
  assert.equal(needsJuradoAlert({ sourceLang: "fr", targetLang: "es" }, fr), false);
  const otroFr = resolveJurado({ lavoriMiembroNombre: "Morton Hansen", sourceLang: "es", targetLang: "fr" }, collabs);
  assert.equal(otroFr.name, "Morton Hansen");
  const pt = resolveJurado({ translatorName: "Juan Silva Moreno", translatorMaec: "3850", sourceLang: "pt", targetLang: "es" });
  assert.deepEqual(pt, { name: null, maec: null, source: null, complete: false });
  assert.ok(needsJuradoAlert({ sourceLang: "pt", targetLang: "es" }, pt));
});

test("solo coincidencia exacta: ni subconjuntos ni una sola palabra", () => {
  assert.equal(resolveJurado({ translatorName: "Morton", sourceLang: "de", targetLang: "es" }, collabs).maec, null);
  const otros = [{ fullName: "Ana María López García", swornNumber: "777" }];
  assert.equal(resolveJurado({ lavoriMiembroNombre: "María López", sourceLang: "pt", targetLang: "es" }, otros).maec, null);
  assert.equal(resolveJurado({ lavoriMiembroNombre: "ana  maria LOPEZ garcía", sourceLang: "pt", targetLang: "es" }, otros).maec, "777");
});

test("sin nº no se afirma el MAEC: solo «Traductor/a: X»", () => {
  const inge = resolveJurado({ translatorName: "Inge Luken", sourceLang: "de", targetLang: "es" });
  assert.equal(juradoSentence("es", inge), "Traductor/a: Inge Luken.");
  assert.doesNotMatch(juradoTextLine("es", inge), /nombrad|jurado\/a/);
  assert.doesNotMatch(buildPayLinkEmail({ name: "X", payUrl: "https://x.net/q/t", translatorName: "Inge Luken" }).body, /nombrad|MAEC/);
});

test("Juan: en francés «Juan Silva» de la fila es la casa; fuera, solo esos dos nombres exactos se quitan", () => {
  assert.deepEqual(resolveJurado({ translatorName: "Juan Silva", sourceLang: "fr", targetLang: "es" }).maec, "3850");
  assert.equal(resolveJurado({ translatorName: "juan silva moreno", translatorMaec: "3850", sourceLang: "en", targetLang: "es" }).name, null);
  assert.equal(resolveJurado({ translatorName: "Juan Moreno", sourceLang: "en", targetLang: "es" }).name, "Juan Moreno");
  assert.equal(resolveJurado({ translatorName: "Silva Moreno", sourceLang: "en", targetLang: "es" }).name, "Silva Moreno");
});

test("textos: nombre y nº, o «se lo indicamos antes del pago», con el enlace al MAEC al final", () => {
  assert.equal(juradoSentence("es", { name: "Ana", maec: "1" }), "La traducción la firma Ana, traductor/a-intérprete jurado/a nº 1 del MAEC.");
  assert.match(juradoSentence("es", {}), /Si desea conocer su nombre y número antes de pagar, respóndanos a este mensaje\./);
  assert.ok(juradoTextLine("de", {}).endsWith(`: ${MAEC_LISTADO_URL}`));
  assert.equal(withJuradoLine("Hola\nVerlo: x\nDudas. – Juan Silva", "J"), "Hola\nVerlo: x\nJ\nDudas. – Juan Silva");
  assert.equal(withJuradoLine("Hola\n\nPague aquí\n\nSaludos,\nFirma", "J"), "Hola\n\nPague aquí\n\nJ\n\nSaludos,\nFirma");
});

test("reseñas: coma decimal salvo en inglés", () => {
  assert.equal(googleRatingLine("es"), "4,9 ★ · 56 reseñas en Google");
  assert.equal(googleRatingLine("de"), "4,9 ★ · 56 Google-Bewertungen");
  assert.equal(googleRatingLine("en"), "4.9 ★ · 56 Google reviews");
  assert.equal(googleRatingLine("fr", { pdf: true }), "4,9/5 · 56 avis sur Google");
});

test("email del presupuesto: sin jurado, frase de espera; el HTML lleva MAEC y reseñas; sin Juan fuera de FR", () => {
  const { body } = buildPayLinkEmail({ name: "Marta", payUrl: "https://x.net/q/t", totalEur: 90, sourceLang: "pt", targetLang: "es" });
  assert.match(body, /Si desea conocer su nombre y número antes de pagar, respóndanos a este mensaje\./);
  const html = renderPayLinkEmailHtml(body, { lang: "es", houseSignature: true });
  assert.ok(html.includes(MAEC_LISTADO_URL));
  assert.ok(html.includes("4,9 ★ · 56 reseñas en Google"));
  assert.ok(!html.includes("Juan Silva") && !html.includes("3850"));
});

test("acuse: reseñas y la frase del nombre y número, sin botón de reseñas", () => {
  const { body } = priceRequestAckText("es", { name: "Marta" });
  assert.match(body, /En su presupuesto verá el nombre y el número del traductor jurado que firma, verificable en el listado oficial del Ministerio\./);
  assert.match(body, /4,9 ★ · 56 reseñas en Google — https:\/\//);
  assert.doesNotMatch(body, /3850/);
});
