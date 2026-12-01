import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteCheckoutCopy } from "../../lib/quote-checkout-copy.ts";

test("quoteCheckoutCopy: par, plazo y quién cobra en el idioma del presupuesto", () => {
  const es = quoteCheckoutCopy({ quoteNumber: "2026-00443", pdfLang: "es", sourceLang: "pt", targetLang: "es", deliveryType: "DIGITAL_PDF", deliveryTerm: "2 días hábiles" });
  assert.equal(es.locale, "es");
  assert.equal(es.name, "Traducción jurada portugués → español · Presupuesto 2026-00443");
  assert.equal(es.description, "PDF con firma electrónica cualificada · Entrega: 2 días hábiles desde el pago");
  assert.match(es.submit, /HBTJ Consultores Lingüísticos S\.L\., la empresa de TraduccionesJuradas\.net/);

  const fr = quoteCheckoutCopy({ quoteNumber: "2026-00001", pdfLang: "fr", sourceLang: "fr", targetLang: "es", deliveryType: "PAPER_SHIP", paymentKind: "balance" });
  assert.equal(fr.locale, "fr");
  assert.match(fr.name, /^Traduction assermentée .* · Second paiement — Devis 2026-00001$/);
  assert.equal(fr.description, "Original papier signé, envoyé par courrier");

  const nl = quoteCheckoutCopy({ quoteNumber: "X", pdfLang: "nl", deliveryType: "DIGITAL_PDF" });
  assert.equal(nl.locale, "en");
  assert.equal(nl.name, "Sworn translation · Quote X");
});
