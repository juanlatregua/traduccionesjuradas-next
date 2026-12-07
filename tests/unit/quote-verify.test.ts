import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { candadoVerificacion, heredarMarcas, isSystemActor, resumenMarcas, VERIFY_BLOCK_CODE } from "../../lib/quote-verify.ts";
import { decideAutoSend } from "../../lib/cierre-math.ts";
import { compararPropuesta } from "../../lib/caso/aprendizaje.ts";

const limpia = { description: "Acta de nacimiento", verifyReasons: [] };
const marcada = { description: "Certificación", verifyReasons: ["«Certificación» lleva 2 anexo(s) dentro: ¿una traducción o varias?"] };

test("candado: un actor system:* nunca envía con alguna línea marcada; sin marcas pasa", () => {
  for (const actor of ["system:agente-bandeja", "system:puerta-fr", "system:cierre-auto", "system:tarifario-auto", "system:autoenvio-150", "SYSTEM:x", "", null]) {
    const c = candadoVerificacion(actor, [limpia, marcada]);
    assert.equal(c.action, "block", String(actor));
    assert.match(c.action === "block" ? c.detail : "", /1 línea\(s\) por verificar.*anexo/);
    assert.deepEqual(candadoVerificacion(actor, [limpia]), { action: "ok" });
  }
  assert.equal(isSystemActor("juan@traduccionesjuradas.net"), false);
});

test("candado: el Enviar de una persona limpia las marcas (y sin marcas no toca nada)", () => {
  assert.deepEqual(candadoVerificacion("juan@traduccionesjuradas.net", [limpia, marcada, marcada]), { action: "clear", lines: 2 });
  assert.deepEqual(candadoVerificacion("juan@traduccionesjuradas.net", [limpia]), { action: "ok" });
});

test("finalizeAndSendQuote aplica el candado antes de reclamar el envío y limpia las marcas en la transacción del sellado", () => {
  const src = readFileSync(new URL("../../lib/quote-send.ts", import.meta.url), "utf8");
  const candado = src.indexOf("candadoVerificacion(opts.actorEmail, quote.lines)");
  assert.ok(candado > 0 && candado < src.indexOf("data: { sendingAt: claimedAt }"), "antes del candado de envío: el borrador se queda intacto");
  assert.match(src, new RegExp(`throw new QuoteSendError\\(\`\\$\\{VERIFY_BLOCK_CODE\\}`));
  assert.match(src, /verificacion\.action === "clear"\) await tx\.quoteLine\.updateMany\(\{ where: \{ quoteId: quote\.id \}, data: \{ verifyReasons: \[\] \} \}\)/);
  assert.equal(VERIFY_BLOCK_CODE, "LINEAS_SIN_VERIFICAR");
});

test("todos los envíos automáticos pasan por finalizeAndSendQuote con actor system:*", () => {
  const actores: Record<string, RegExp> = {
    "lib/cierre.ts": /actorEmail: "system:cierre-auto"[\s\S]*actorEmail: "system:tarifario-auto"/,
    "lib/agente-bandeja.ts": /const ACTOR = "system:agente-bandeja"[\s\S]*finalizeAndSendQuote\(\{\s*quoteId: quote\.id,\s*actorEmail: ACTOR/,
    "lib/puerta-fr.ts": /const ACTOR = "system:puerta-fr"[\s\S]*finalizeAndSendQuote\(\{\s*quoteId: quote\.id,\s*actorEmail: ACTOR/,
    "lib/entrada/server.ts": /finalizeAndSendQuote\(\{\s*quoteId: draft\.quoteId,\s*actorEmail: "system:puerta-fr"/,
    "lib/autoenvio-150.ts": /const ACTOR = "system:autoenvio-150"[\s\S]*finalizeAndSendQuote\(\{ quoteId: q\.id, actorEmail: ACTOR/,
    "lib/learned-rates.ts": /finalizeAndSendQuote\(\{\s*quoteId: created\.id,\s*actorEmail: opts\.adminCreatedBy/,
  };
  for (const [file, re] of Object.entries(actores)) assert.match(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"), re, file);
  // createAutoQuote envía con adminCreatedBy: todos sus orígenes son system:*.
  for (const file of ["lib/encargo-cerrado.ts", "lib/lavori-directo.ts", "lib/learned-rates.ts", "lib/caso/presupuestar-server.ts", "lib/entrada/server.ts"]) {
    const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    for (const m of src.matchAll(/adminCreatedBy: ("[^"]+"|ACTOR)/g)) assert.match(m[1], /^"system:|^ACTOR$/, `${file}: ${m[1]}`);
  }
});

test("la decisión de envío solo (evaluateDraftAutoSend → decideAutoSend) frena con las marcas antes de intentarlo", () => {
  const base = { sourceLang: "en", targetLang: "es", quoteStatus: "DRAFT", sentAt: null, sendingAt: null, netCents: 5000, customerEmail: "a@b.com", customerPhone: null, marginDetail: null, costMissing: false, heldByJuan: false, duplicate: null, alreadyCustomer: null };
  assert.deepEqual(decideAutoSend(base), { action: "send" });
  const d = decideAutoSend({ ...base, avisos: [resumenMarcas([marcada])!] });
  assert.equal(d.action, "alert");
  assert.match(d.action === "alert" ? d.reasons[0] : "", /por verificar/);
  assert.equal(resumenMarcas([limpia]), null);
  assert.match(readFileSync(new URL("../../lib/cierre.ts", import.meta.url), "utf8"), /avisos: \[resumenMarcas\(quote\.lines\)\]/);
});

test("guardar el presupuesto no pierde las marcas: siguen a su documento; una línea nueva nace sin marca", () => {
  const antes = [
    { description: "A", sourceFileUrl: "u1", pageStart: 1, verifyReasons: ["duda A"] },
    { description: "B", sourceFileUrl: "u1", pageStart: 3, verifyReasons: [] },
    { description: "Sin archivo", verifyReasons: ["duda C"] },
  ];
  const despues = [
    { description: "B (corregida)", sourceFileUrl: "u1", pageStart: 3 },
    { description: "A con otro texto", sourceFileUrl: "u1", pageStart: 1 },
    { description: "sin archivo " },
    { description: "Línea nueva" },
  ];
  assert.deepEqual(heredarMarcas(antes, despues), [[], ["duda A"], ["duda C"], []]);
});

test("aprendizaje: propuesto vs enviado guarda qué líneas venían marcadas y si salieron tal cual", () => {
  const p = (url: string, unitPrice: number, verify: string[] = [], priceSource = "fr_tariff") => ({ description: url, quantity: 1, unitPrice, supplierUnitCost: 0, sourceFileUrl: url, pageStart: 1, docKind: "other", priceSource, verify });
  const e = (url: string, unitPrice: number) => ({ description: url, quantity: 1, unitPrice, supplierUnitCost: 0, sourceFileUrl: url, pageStart: 1 });
  const c = compararPropuesta([p("a", 30, ["anexos"]), p("b", 35, ["anexos"]), p("c", 25, [], "customer_rate"), p("d", 30, ["recuento"])], [e("a", 30), e("b", 70), e("c", 25)]);
  assert.equal(c.marcadas, 3);
  assert.equal(c.marcadasIguales, 1);
  assert.deepEqual(c.lineas.map((x) => [x.descripcion, x.marcada, x.resultado, x.priceSource]), [
    ["a", true, "igual", "fr_tariff"],
    ["b", true, "precio", "fr_tariff"],
    ["c", false, "igual", "customer_rate"],
    ["d", true, "quitada", "fr_tariff"],
  ]);
  assert.deepEqual(c.lineas[0].motivos, ["anexos"]);
  assert.equal(c.lineas[1].enviado, 70);
});
