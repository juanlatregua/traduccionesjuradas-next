import test from "node:test";
import assert from "node:assert/strict";
import {
  channelPriceToBaseCents,
  baseToChannelPriceCents,
  directQuoteLines,
  isAnomalousPrice,
  exceedsQuotedCost,
  isDiscardableLeadStatus,
  DOC_FLOOR_CENTS,
} from "../../lib/lavori-directo-math.ts";

// Funnel directo (Juan, 15-sep-2026): el jurado da su cifra en base o en
// líquido a cobrar (base × 1,06); el presupuesto sale con +20 % sobre la base.

test("channelPriceToBaseCents: payable_iva_irpf divide entre 1,06 (Daniela 100 € → base 94,34)", () => {
  assert.equal(channelPriceToBaseCents(10000, "payable_iva_irpf"), 9434);
});

test("channelPriceToBaseCents: total_con_iva divide entre 1,21 (Nielson 60 € → base 49,59; 45 € → 37,19) e ida y vuelta exacta", () => {
  assert.equal(channelPriceToBaseCents(6000, "total_con_iva"), 4959);
  assert.equal(channelPriceToBaseCents(4500, "total_con_iva"), 3719);
  for (const b of [1, 99, 3719, 4959, 12345]) assert.equal(channelPriceToBaseCents(baseToChannelPriceCents(b, "total_con_iva"), "total_con_iva"), b);
});

test("channelPriceToBaseCents: base se queda igual", () => {
  assert.equal(channelPriceToBaseCents(10000, "base"), 10000);
});

test("Daniela 62 € payable, 2 docs 100/75 pal: base 5849, Σcost exacto y suelo por doc", () => {
  const base = channelPriceToBaseCents(6200, "payable_iva_irpf");
  assert.equal(base, 5849);
  const lines = directQuoteLines(base, [{ words: 100 }, { words: 75 }]);
  assert.equal(lines.length, 2);
  const sumCost = lines.reduce((a, l) => a + l.costCents, 0);
  assert.equal(sumCost, base, "la suma de costes tiene que ser EXACTA (el último absorbe el redondeo)");
  for (const l of lines) assert.ok(l.clientCents >= DOC_FLOOR_CENTS, "nunca por debajo del suelo de 40 €");
  // Reparto proporcional a palabras (100/175 y 75/175). Regla única (4-dic): 33,42 € / 0,75 = 44,56
  // → 45 € (base entera; antes ×1,30 = 43,45 → 44); 25,07 € → 35,07 (mín. +10 €) < suelo 40 €.
  assert.deepEqual(lines.map((l) => l.costCents), [3342, 2507]);
  assert.deepEqual(lines.map((l) => l.clientCents), [4500, 4000]);
});

test("directo: la tarifa aprobada manda (baja al euro) y la regla solo es suelo — Daniela 00352", () => {
  // Daniela 35 € líquido → base 3302; regla (4-dic) 33,02 / 0,75 = 44,03 → 45 € (antes coste + 10 € → 44).
  // Tarifa aprobada 48 € por encima de la regla: sale 48, no 45.
  assert.deepEqual(directQuoteLines(3302, [{ words: 120, tariffCents: 4800 }]).map((l) => l.clientCents), [4800]);
  // Tarifa con céntimos: baja al euro.
  assert.deepEqual(directQuoteLines(3302, [{ words: 120, tariffCents: 4845 }]).map((l) => l.clientCents), [4800]);
  // Tarifa por debajo de la regla: manda la regla (nunca perder).
  assert.deepEqual(directQuoteLines(3302, [{ words: 120, tariffCents: 3500 }]).map((l) => l.clientCents), [4500]);
  // Sin tarifa: la regla.
  assert.deepEqual(directQuoteLines(3302, [{ words: 120, tariffCents: null }]).map((l) => l.clientCents), [4500]);
});

test("Morton 10 € base, 1 doc: suelo de 40 € manda", () => {
  const base = channelPriceToBaseCents(1000, "base");
  const lines = directQuoteLines(base, [{ words: 250 }]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].costCents, 1000);
  assert.equal(lines[0].clientCents, 4000);
});

test("Lourdes 140 € base, 1 doc: regla única (25 % sobre la venta) por encima del suelo", () => {
  const base = channelPriceToBaseCents(14000, "base");
  const lines = directQuoteLines(base, [{ words: 900 }]);
  assert.equal(lines[0].costCents, 14000);
  assert.equal(lines[0].clientCents, 18700); // 140 / 0,75 = 186,67 → 187 € (antes ×1,25 = 175)
});

test("sin palabras en algún documento, reparto a partes iguales", () => {
  const lines = directQuoteLines(9000, [{ words: 500 }, { words: null }]);
  assert.equal(lines[0].costCents, 4500);
  assert.equal(lines[1].costCents, 4500);
  assert.equal(lines[0].costCents + lines[1].costCents, 9000);
});

test("isAnomalousPrice: sin madurez de historial (<3 muestras) nunca es anómalo", () => {
  assert.equal(isAnomalousPrice(50, [10, 12]), false);
  assert.equal(isAnomalousPrice(500, []), false);
});

test("isAnomalousPrice: por encima de 2× la mediana del historial SÍ es anómalo", () => {
  const historial = [8, 9, 10, 11, 12]; // mediana 10
  assert.equal(isAnomalousPrice(20, historial), false, "exactamente 2x no es anómalo");
  assert.equal(isAnomalousPrice(21, historial), true, "por encima de 2x sí");
});

test("exceedsQuotedCost: dentro de la tolerancia de 1 céntimo no excede", () => {
  assert.equal(exceedsQuotedCost(5849, 5849), false);
  assert.equal(exceedsQuotedCost(5850, 5849), false, "1 céntimo de redondeo tolerado");
});

test("exceedsQuotedCost: por encima del coste presupuestado SÍ excede", () => {
  assert.equal(exceedsQuotedCost(5851, 5849), true);
  assert.equal(exceedsQuotedCost(10000, 5849), true, "Daniela sube de 62 € a mucho más tras enviar el presupuesto");
});

test("spreadCents reparte exacto y cae a partes iguales sin pesos", async () => {
  const { spreadCents } = await import("../../lib/lavori-directo-math.ts");
  assert.deepEqual(spreadCents(10000, [1, 1]), [5000, 5000]);
  assert.deepEqual(spreadCents(10000, [3, 1]), [7500, 2500]);
  assert.deepEqual(spreadCents(10001, [1, 1, 1]).reduce((a, b) => a + b, 0), 10001);
  assert.deepEqual(spreadCents(9000, [0, 5]), [4500, 4500]); // un peso vacío → partes iguales
  assert.deepEqual(spreadCents(5000, []), []);
});

test("el precio del motor manda salvo que el margen no dé", async () => {
  const { clientCentsWithMotorPrice } = await import("../../lib/lavori-directo-math.ts");
  // Motor 120 €, coste real 50 € → se respeta el motor (margen de sobra).
  assert.equal(clientCentsWithMotorPrice(12000, 5000), 12000);
  // Motor 55 €, coste 50 € → margen insuficiente: sube a la regla única (50 / 0,75 = 66,67 → 67 €; antes ×1,30 = 65).
  assert.equal(clientCentsWithMotorPrice(5500, 5000), 6700);
  // Motor por debajo del suelo de 40 €/doc con coste pequeño → suelo.
  assert.equal(clientCentsWithMotorPrice(2500, 1000), 4000);
  // Sin precio del motor → regla pura.
  assert.equal(clientCentsWithMotorPrice(0, 10000), 13400); // 100 / 0,75 = 133,34 → 134 € (antes ×1,25 = 125)
});

test("tarifa por página publicada: el precio manda, no se sube por margen", async () => {
  const { clientCentsWithMotorPrice, canAutoQuote } = await import("../../lib/lavori-directo-math.ts");
  // Coste 25 €/pág, precio 30 € → se queda en 30 y el margen (16,7 %) permite auto-envío.
  assert.equal(clientCentsWithMotorPrice(3000, 2500, 0, true), 3000);
  assert.equal(canAutoQuote(3000, 2500), true);
  // Coste 28 €/pág → sigue en 30 € (no se sube) y el margen (6,7 %) NO permite auto-envío: revisión de Juan.
  assert.equal(clientCentsWithMotorPrice(3000, 2800, 0, true), 3000);
  assert.equal(canAutoQuote(3000, 2800), false);
});

// Cifra propuesta al jurado (orden Juan 21-sep-2026): el coste del tarifario
// aprendido, solo si TODOS los documentos tienen tipo y tarifa.
const { proposedCostCents, acceptsNewPrice, acceptanceMatchesPrice, isDirectLeadRequest } = await import("../../lib/lavori-directo-math.ts");
const { buildPriceRequestPayload } = await import("../../lib/lavori-bridge.ts");

const docRate = (costCents: number, wordsRef: number | null = null) => ({ unit: "doc", costCents, wordsRef });

test("proposedCostCents: todos conocidos → suma de costes base (doc + kword)", () => {
  const cents = proposedCostCents(
    [
      { docType: "birth_certificate", words: 200, rate: docRate(3500, 220) },
      { docType: "criminal_record", words: 2000, rate: { unit: "kword", costCents: 4000, wordsRef: null } },
    ],
    "base"
  );
  assert.equal(cents, 3500 + 8000);
});

test("proposedCostCents: un tipo desconocido o sin tarifa → sin cifra", () => {
  const ok = { docType: "birth_certificate", words: 200, rate: docRate(3500) };
  assert.equal(proposedCostCents([ok, { docType: "other", words: 200, rate: docRate(3500) }], "base"), null);
  assert.equal(proposedCostCents([ok, { docType: null, words: 200, rate: docRate(3500) }], "base"), null);
  assert.equal(proposedCostCents([ok, { docType: "diploma", words: 200, rate: null }], "base"), null);
  assert.equal(proposedCostCents([ok, { docType: "diploma", words: 900, rate: docRate(3500, 200) }], "base"), null, "fuera de ±30 % de tamaño");
  assert.equal(proposedCostCents([], "base"), null);
});

test("proposedCostCents: Daniela cotiza en líquido → la base ×1,06, y vuelve a la misma base", () => {
  const cents = proposedCostCents([{ docType: "birth_certificate", words: 150, rate: docRate(9434) }], "payable_iva_irpf");
  assert.equal(cents, 10000);
  assert.equal(channelPriceToBaseCents(cents!, "payable_iva_irpf"), 9434);
  for (const b of [1, 99, 4000, 5849, 12345]) assert.equal(channelPriceToBaseCents(baseToChannelPriceCents(b, "payable_iva_irpf"), "payable_iva_irpf"), b);
});

test("buildPriceRequestPayload: la cifra va en la descripción y en cifraOrientativa, nunca en paraTi", () => {
  const route = { lang: "pt", par: "PT>ES", candidatos: ["nhucqnd3q4znddxhe8qs5c51"] };
  const p = buildPriceRequestPayload({ reference: "LEAD-X", route, documentos: [], cifra: { cents: 4550, tipos: ["certificado de nacimiento"] } });
  assert.equal(p.cifraOrientativa, "45.50");
  assert.match(p.descripcion, /Te proponemos 45,50 € \(lo que se ha pagado antes por certificado de nacimiento\)\. Confírmalo o pasa tu precio\./);
  assert.equal(p.paraTi, undefined);
  assert.equal(p.precioCliente, undefined);
  const sin = buildPriceRequestPayload({ reference: "LEAD-X", route, documentos: [], cifra: null });
  assert.equal(sin.cifraOrientativa, undefined);
  assert.doesNotMatch(sin.descripcion, /Te proponemos/);
});

test("acceptsNewPrice: en el carril directo gana el primer precio; el mismo jurado puede corregir el suyo", () => {
  const d = (priceCents: number | null, miembroId: string | null) => ({ priceCents, miembroId, createdBy: "puerta-directo:retenido" });
  assert.equal(acceptsNewPrice(d(null, null), "cristina"), true);
  assert.equal(acceptsNewPrice(d(5000, "cristina"), "maria-carmen"), false);
  assert.equal(acceptsNewPrice(d(5000, "cristina"), null), false);
  assert.equal(acceptsNewPrice(d(5000, "cristina"), "cristina"), true);
  assert.equal(acceptsNewPrice(d(5000, null), "maria-carmen"), false, "un primer precio sin miembro tampoco se pisa");
});

test("acceptsNewPrice: fuera del carril directo (NL multi, reapertura, one-tap) la última cifra pisa como siempre", () => {
  for (const createdBy of ["puerta-auto", "directo-escalado", "one-tap", null]) {
    assert.equal(acceptsNewPrice({ priceCents: 5000, miembroId: "dolores", createdBy }, "daniela"), true, String(createdBy));
  }
  assert.equal(isDirectLeadRequest("puerta-directo"), true);
  assert.equal(isDirectLeadRequest("directo-escalado"), false);
});

test("acceptanceMatchesPrice: la aceptación de otra jurada no se mezcla con la cifra", () => {
  assert.equal(acceptanceMatchesPrice({ priceCents: 5000, miembroId: "cristina" }, "maria-carmen"), false);
  assert.equal(acceptanceMatchesPrice({ priceCents: 5000, miembroId: "cristina" }, "cristina"), true);
  assert.equal(acceptanceMatchesPrice({ priceCents: null, miembroId: null }, "cristina"), true);
});

test("tarifario al pagar: Daniela base 39,62 → paraTi 42,00 → coste guardado 39,62", async () => {
  const paraTi = baseToChannelPriceCents(3962, "payable_iva_irpf");
  assert.equal(paraTi, 4200);
  assert.equal(channelPriceToBaseCents(paraTi, "payable_iva_irpf"), 3962, "assignLavoriAcceptance divide una sola vez");
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../../lib/workflow-server.ts", import.meta.url), "utf8");
  assert.match(src, /const paraTiCents = baseToChannelPriceCents\(costeBaseCents, priceBasisForMember\(q\?\.lavoriMiembroId\)\)/);
  const assign = await readFile(new URL("../../lib/lavori-assign.ts", import.meta.url), "utf8");
  assert.equal((assign.match(/channelPriceToBaseCents\(/g) || []).length, 1);
});

test("el carril directo nunca envía el presupuesto al cliente (orden Juan 21-sep-2026)", async () => {
  const { readFile } = await import("node:fs/promises");
  const directo = await readFile(new URL("../../lib/lavori-directo.ts", import.meta.url), "utf8");
  const cuerpo = directo.slice(directo.indexOf("export async function autoQuoteFromDirectPrice"), directo.indexOf("export type EscalateStaleDirectResult"));
  const sends = cuerpo.match(/\bsend:\s*[^,\n]+/g) || [];
  assert.deepEqual(sends, ["send: false"]);
  assert.doesNotMatch(cuerpo, /finalizeAndSendQuote/);
  const eventos = await readFile(new URL("../../app/api/lavori/eventos/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(eventos, /puerta-directo:enviado/);
});

test("Daniela: 42 € líquidos se aprenden como 39,62 € de base y la cifra propuesta vuelve a 42 €", async () => {
  const base = channelPriceToBaseCents(4200, "payable_iva_irpf");
  assert.equal(base, 3962);
  assert.equal(proposedCostCents([{ docType: "birth_certificate", words: 150, rate: docRate(base) }], "payable_iva_irpf"), 4200);
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../../lib/learned-rates.ts", import.meta.url), "utf8");
  const cuerpo = src.slice(src.indexOf("export async function learnFromLeadPrice"), src.indexOf("export async function learnFromOrderPrice"));
  assert.match(cuerpo, /channelPriceToBaseCents\(lead\.priceCents, priceBasisForMember\(lead\.miembroId\)\)/);
  const orden = src.slice(src.indexOf("export async function learnFromOrderPrice"), src.indexOf("export async function learnFromPaidQuote"));
  assert.match(orden, /channelPriceToBaseCents\(opts\.priceCents, priceBasisForMember\(opts\.miembroId\)\)/);
});

test("isDiscardableLeadStatus: solo SENT y PRICED se pueden descartar (botón «Descartar»)", () => {
  assert.equal(isDiscardableLeadStatus("SENT"), true);
  assert.equal(isDiscardableLeadStatus("PRICED"), true);
  assert.equal(isDiscardableLeadStatus("ACCEPTED"), false);
  assert.equal(isDiscardableLeadStatus("ESCALATED"), false);
  assert.equal(isDiscardableLeadStatus("DISCARDED"), false, "ya descartada no se vuelve a descartar");
});

test("un precio_propuesto o encargo_aceptado sobre una solicitud DESCARTADA no la reabre (eventos/route.ts)", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../../app/api/lavori/eventos/route.ts", import.meta.url), "utf8");
  assert.match(
    src,
    /\(lead\.status === "DISCARDED" \|\| lead\.status === "RETIRED" \|\| lead\.status === "RETIRING"\) && \(evento === "precio_propuesto" \|\| evento === "encargo_aceptado"\)/,
    "guardia terminal para DISCARDED, igual que ESCALATED"
  );
});

test("la solicitud directa de PT va solo a Cristina, en base (26-nov; Juan Amor y Nielson fuera)", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../../lib/lavori-directo.ts", import.meta.url), "utf8");
  const pt = src.slice(src.indexOf("  pt: {"), src.indexOf("  it: {"));
  assert.match(pt, /nhucqnd3q4znddxhe8qs5c51.*priceBasis: "base"/);
  assert.doesNotMatch(pt, /rk1x2kq63rm6ba6mco7c6u2k/);
  assert.doesNotMatch(pt, /zyuep34us3e33h3fd98w3yyz/);
  const puerta = await readFile(new URL("../../lib/puerta-request-quote.ts", import.meta.url), "utf8");
  assert.match(puerta, /candidatos: directos\.map\(\(d\) => d\.miembroId\)/);
});

test("puerta NL/PT sin encargo cerrado: pide precio al directo; el aviso «sin directo» solo si no salió", async () => {
  const { readFile } = await import("node:fs/promises");
  const puerta = await readFile(new URL("../../lib/puerta-request-quote.ts", import.meta.url), "utf8");
  assert.doesNotMatch(puerta, /\} else if \(closedLang\) \{/);
  assert.match(puerta, /if \(!esDirecto && closedLang\) \{/);
  assert.ok(puerta.indexOf("await directMembersFor(leadLang)") < puerta.indexOf("if (!esDirecto && closedLang)"));
  assert.ok(puerta.indexOf("} else if (hermana) {") < puerta.indexOf("await directMembersFor(leadLang)"));
});

test("workingHoursMadrid: la ventana del carril directo no cuenta la noche (Gabriel, 23-sep)", async () => {
  const { workingHoursMadrid } = await import("../../lib/lavori-directo-math.ts");
  // 22-sep 23:40 UTC (01:40 Madrid) → 23-sep 06:30 UTC (08:30 Madrid): solo media hora laborable.
  assert.equal(workingHoursMadrid(new Date("2026-09-22T23:40:00Z"), new Date("2026-09-23T06:30:00Z")), 0.5);
  // 08:00 → 14:00 de Madrid (verano, UTC+2): 6 h laborables.
  assert.equal(workingHoursMadrid(new Date("2026-09-23T06:00:00Z"), new Date("2026-09-23T12:00:00Z")), 6);
  // De las 20:00 a las 09:00 del día siguiente: 1 h (20-21) + 1 h (08-09).
  assert.equal(workingHoursMadrid(new Date("2026-09-23T18:00:00Z"), new Date("2026-09-24T07:00:00Z")), 2);
  assert.equal(workingHoursMadrid(new Date("2026-09-24T07:00:00Z"), new Date("2026-09-23T07:00:00Z")), 0);
  // Viernes 25-sep 17:00 Madrid → lunes 28-sep 12:00 Madrid: 4 h el viernes + 4 h el lunes (el fin de semana no cuenta).
  assert.equal(workingHoursMadrid(new Date("2026-09-25T15:00:00Z"), new Date("2026-09-28T10:00:00Z")), 8);
  // Un festivo tampoco cuenta.
  assert.equal(workingHoursMadrid(new Date("2026-10-12T06:00:00Z"), new Date("2026-10-12T12:00:00Z"), new Set(["2026-10-12"])), 0);
});

test("apostilla suelta DE (+5 €, sin coste) no sube al suelo de 40 €", async () => {
  const { isLooseApostilleLine } = await import("../../lib/pricing-engine/page-pricing.ts");
  const { clientCentsWithMotorPrice } = await import("../../lib/lavori-directo-math.ts");
  assert.equal(isLooseApostilleLine(5, 0), true);
  assert.equal(isLooseApostilleLine(5, 3), false);
  assert.equal(isLooseApostilleLine(30, 0), false);
  assert.equal(clientCentsWithMotorPrice(500, 0, 0, true), 500);
});

test("margen Auto no-FR: coste 0 o fila con nota no recibe el suelo de 40 €", async () => {
  const { autoClientPriceForRow } = await import("../../lib/quote-math.ts");
  assert.equal(autoClientPriceForRow(0), 0);
  assert.equal(autoClientPriceForRow(NaN), 0);
  assert.equal(autoClientPriceForRow(10, true) < 40, true);
  assert.equal(autoClientPriceForRow(10), 40);
});
