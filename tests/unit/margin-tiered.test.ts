import test from "node:test";
import assert from "node:assert/strict";
import { marginPctForCost, isFrenchForeign, clientPriceFromCost } from "../../lib/quote-math.ts";

test("marginPctForCost: tramos 30/25/20 por coste (sin IVA)", () => {
  assert.equal(marginPctForCost(50), 30);
  assert.equal(marginPctForCost(99.99), 30);
  assert.equal(marginPctForCost(100), 25);
  assert.equal(marginPctForCost(150), 25);
  assert.equal(marginPctForCost(189.99), 25);
  assert.equal(marginPctForCost(190), 20);
  assert.equal(marginPctForCost(200), 20);
  assert.equal(marginPctForCost(0), 30);
  assert.equal(marginPctForCost(-5), 30); // negativo saneado a 0 → tramo bajo
});

test("isFrenchForeign: par y código suelto, ambos sentidos", () => {
  assert.equal(isFrenchForeign("fr"), true);
  assert.equal(isFrenchForeign("fr-es"), true);
  assert.equal(isFrenchForeign("es-fr"), true);
  assert.equal(isFrenchForeign("FR-ES"), true);
  assert.equal(isFrenchForeign("en"), false);
  assert.equal(isFrenchForeign("en-es"), false);
  assert.equal(isFrenchForeign("es-en"), false);
  assert.equal(isFrenchForeign(""), false);
  assert.equal(isFrenchForeign(null), false);
  assert.equal(isFrenchForeign(undefined), false);
});

test("clientPriceFromCost: no-FR aplica tiered, FR no aplica margen", () => {
  // no francés
  assert.equal(clientPriceFromCost(50, "en"), 65); // 50×1.30
  assert.equal(clientPriceFromCost(150, "de"), 187.5); // 150×1.25
  assert.equal(clientPriceFromCost(200, "it"), 240); // 200×1.20
  assert.equal(clientPriceFromCost(100, "pt"), 125); // borde inferior 25%
  assert.equal(clientPriceFromCost(190, "ar"), 228); // borde inferior 20%
  assert.equal(clientPriceFromCost(50, "en-es"), 65); // par
  assert.equal(clientPriceFromCost(50, "es-en"), 65); // par invertido
  // francés → sin margen a cualquier coste
  assert.equal(clientPriceFromCost(50, "fr"), 50);
  assert.equal(clientPriceFromCost(150, "fr-es"), 150);
  assert.equal(clientPriceFromCost(200, "es-fr"), 200);
});

/* ───── Regla única del precio automático no-FR (Juan, 9-oct-2026) ───── */
import { autoClientPriceFromCost, autoClientPriceCentsFromCost } from "../../lib/quote-math.ts";
import { priceDocWithRate } from "../../lib/learned-rates-math.ts";
import { clientBaseFromQuote } from "../../lib/pricing-engine/page-pricing.ts";

test("autoClientPriceFromCost: max(suelo, min(coste×1,6, max(coste×(1+m), ⌈coste/0,75⌉, coste+10)))", () => {
  assert.equal(autoClientPriceFromCost(35), 46.67); // 35 / 0,75 = 46,666 → 46,67 al alza (antes ×1,30 = 45,50)
  assert.equal(autoClientPriceFromCost(5), 40, "suelo");
  assert.equal(autoClientPriceFromCost(20), 40, "el suelo gana al tope (20×1,6 = 32)");
  assert.equal(autoClientPriceFromCost(150), 200); // 150 / 0,75 (antes ×1,25 = 187,50)
  assert.equal(autoClientPriceFromCost(300), 400); // 300 / 0,75 (antes ×1,20 = 360)
  assert.equal(autoClientPriceFromCost(60), 80); // 60 / 0,75 (antes ×1,30 = 78)
});

test("autoClientPriceFromCost: mínimo +10 € y tope +60 % sin suelo", () => {
  assert.equal(autoClientPriceFromCost(30, 0), 40, "30×1,3 = 39 < 30/0,75 = 30+10 = 40");
  assert.equal(autoClientPriceFromCost(10, 0), 16, "10+10 = 20 supera el tope 16");
  assert.equal(autoClientPriceFromCost(0, 0), 0);
  assert.equal(autoClientPriceCentsFromCost(6000), 8000); // 60 / 0,75 = 80 (antes ×1,30 = 78)
  assert.equal(autoClientPriceCentsFromCost(500), 4000);
});

test("tarifario aprendido: sin precio aprendido usa la regla; con precio aprobado lo respeta", () => {
  assert.equal(priceDocWithRate({ unit: "doc", costCents: 6000, clientCents: null }, null).clientCents, 8000); // 60 / 0,75 = 80 (antes 78)
  assert.equal(priceDocWithRate({ unit: "doc", costCents: 3500, clientCents: null }, null).clientCents, 4700); // 35 / 0,75 = 46,67 → 47 (antes 46)
  assert.equal(priceDocWithRate({ unit: "doc", costCents: 3302, clientCents: 4545 }, null).clientCents, 4500); // aprobada 45,45 → 45 ≥ regla 44,03 → 45
  assert.equal(priceDocWithRate({ unit: "doc", costCents: 3302, clientCents: 4845 }, null).clientCents, 4800); // aprobada por encima de la regla: manda
  assert.equal(priceDocWithRate({ unit: "doc", costCents: 6000, clientCents: 9000 }, null).clientCents, 9000);
  assert.deepEqual(priceDocWithRate({ unit: "kword", costCents: 3000, clientCents: null }, 2000), { clientCents: 8000, costCents: 6000 }); // 60 / 0,75 = 80 (antes 78)
});

test("puerta: no-FR con la regla (sin suelo propio); FR sin margen", () => {
  const q = { basePrice: 60, urgentPrice: 75 };
  assert.equal(clientBaseFromQuote(q, "de"), 80); // 60 / 0,75 = 80 (antes ×1,30 = 78)
  assert.equal(clientBaseFromQuote(q, "fr"), 60);
  assert.equal(clientBaseFromQuote({ basePrice: 20, urgentPrice: 25 }, "de"), 30, "20+10 = 30 ≤ 32");
});

test("orden 4-dic-2026: precio automático no-FR ≥ coste / 0,75 (25 % sobre la venta) y ≥ 40 € con suelo", () => {
  for (const cost of [10, 33.02, 39.62, 47.17, 100, 173, 300]) {
    const conSuelo = autoClientPriceFromCost(cost);
    const sinSuelo = autoClientPriceFromCost(cost, 0);
    assert.ok(conSuelo >= cost / 0.75 && conSuelo >= 40, `coste ${cost}: ${conSuelo}`);
    assert.ok(sinSuelo >= cost / 0.75, `coste ${cost} sin suelo: ${sinSuelo}`);
    assert.ok((conSuelo - cost) / conSuelo >= 0.25, `margen sobre venta coste ${cost}`);
    assert.ok(autoClientPriceCentsFromCost(Math.round(cost * 100)) >= Math.round(cost * 100) / 0.75);
  }
  assert.equal(autoClientPriceFromCost(173), 230.67, "Vanessa 173 € → mínimo 230,67 €");
  assert.equal(autoClientPriceFromCost(33.02), 44.03);
  assert.equal(autoClientPriceFromCost(39.62), 52.83);
  assert.equal(autoClientPriceFromCost(47.17), 62.9);
});
