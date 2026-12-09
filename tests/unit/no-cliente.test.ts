import { test } from "node:test";
import assert from "node:assert/strict";
import { esNoCliente } from "../../lib/no-cliente-math.ts";

test("no cliente: casa por email, por teléfono (9 dígitos) o por caso", () => {
  const set = { emails: new Set(["vincent.garnier@lepetitjournal.com"]), phones: new Set(["653987528"]), casos: new Set(["caso1"]) };
  assert.equal(esNoCliente(set, { email: "Vincent.Garnier@lepetitjournal.com " }), true);
  assert.equal(esNoCliente(set, { phone: "+34 653 98 75 28" }), true);
  assert.equal(esNoCliente(set, { casoId: "caso1" }), true);
  assert.equal(esNoCliente(set, { email: "cliente@gmail.com", phone: "600111222", casoId: "otro" }), false);
  assert.equal(esNoCliente({ ...set, emails: new Set(["34600@whatsapp.local"]) }, { email: "34600@whatsapp.local" }), false);
});
