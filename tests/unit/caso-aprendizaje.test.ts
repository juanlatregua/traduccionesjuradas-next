import test from "node:test";
import assert from "node:assert/strict";
import { compararPropuesta } from "../../lib/caso/aprendizaje.ts";

const l = (url: string, unitPrice: number, supplierUnitCost = 0, description = url) => ({ description, quantity: 1, unitPrice, supplierUnitCost, sourceFileUrl: url, pageStart: 1 });

test("propuesto vs enviado: igual, precio cambiado, quitada y añadida", () => {
  assert.equal(compararPropuesta([l("a", 30)], [l("a", 30)]).igual, true);
  const c = compararPropuesta([l("a", 40, 10), l("b", 40, 10)], [l("a", 20, 15), l("c", 30)]);
  assert.equal(c.netoPropuesto, 80);
  assert.equal(c.netoEnviado, 50);
  assert.deepEqual(c.cambios.map((x) => x.tipo).sort(), ["añadida", "precio", "quitada"]);
  const p = c.cambios.find((x) => x.tipo === "precio")!;
  assert.equal(p.propuesto, 40);
  assert.equal(p.enviado, 20);
  assert.equal(p.costeEnviado, 15);
});

test("sin URL de archivo se emparejan por descripción", () => {
  const c = compararPropuesta([{ description: "Acta", quantity: 1, unitPrice: 30, supplierUnitCost: 0 }], [{ description: "acta ", quantity: 1, unitPrice: 30, supplierUnitCost: 0 }]);
  assert.equal(c.igual, true);
});
