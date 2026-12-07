import { test } from "node:test";
import assert from "node:assert/strict";
import { juradoDeCartera } from "../../lib/entrada/flow.ts";

test("sin jurado solo si la cartera viva no tiene a nadie de la lengua", () => {
  assert.equal(juradoDeCartera(true, 1, 1), "si");
  assert.equal(juradoDeCartera(true, 1, 0), "desconocido", "Morton existe pero no está libre: no se cierra la entrada");
  assert.equal(juradoDeCartera(true, 0, 0), "no");
  assert.equal(juradoDeCartera(false, 0, 0), "desconocido");
});
