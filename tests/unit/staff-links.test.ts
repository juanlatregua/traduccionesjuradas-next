import test from "node:test";
import assert from "node:assert/strict";
import { abs, hrefBandeja, hrefCaso, hrefCliente, hrefConstructor, hrefLectura, hrefMontarDeBandeja, hrefPedido, hrefPresupuesto, hrefSolicitud } from "../../lib/staff-links.ts";

test("enlaces de staff: mismas URLs que los literales de antes", () => {
  assert.equal(abs(hrefPedido("TJ-2026-0042")), "https://www.traduccionesjuradas.net/zona-traductor/pedido/TJ-2026-0042");
  assert.equal(abs(hrefPresupuesto("abc"), "http://x"), "http://x/zona-traductor/presupuestos/abc");
  assert.equal(hrefCaso("c1"), "/zona-traductor/caso/c1");
  assert.equal(hrefCliente("a+b@x.com"), "/zona-traductor/clientes/a%2Bb%40x.com");
  assert.equal(hrefConstructor(), "/zona-traductor/presupuesto");
  assert.equal(hrefConstructor({ lead: "L 1", exp: undefined }), "/zona-traductor/presupuesto?lead=L%201");
  assert.equal(hrefConstructor(new URLSearchParams({ session: "s", customerEmail: "a@b.c" })), "/zona-traductor/presupuesto?session=s&customerEmail=a%40b.c");
  assert.equal(hrefLectura({ caso: "C1" }), "/zona-traductor/lectura?caso=C1");
  assert.equal(hrefBandeja(), "/zona-traductor/bandeja");
  assert.equal(hrefBandeja("m 1"), "/zona-traductor/bandeja?id=m%201");
  assert.equal(hrefSolicitud({ ref: "R1", expedienteRef: "puerta:x" }), "/zona-traductor/presupuesto?lead=R1");
  assert.equal(hrefSolicitud({ ref: "R1", expedienteRef: "E1" }), "/zona-traductor/presupuesto?lead=R1&exp=E1");
});

test("montar desde la bandeja: el constructor nuevo del caso; el antiguo solo sin ficha ni lectura, o sin documentos", () => {
  const base = { inbox: "m1", exp: "EXP-ABC234", casoId: "c1", fichaOn: true, lecturaOn: false };
  assert.equal(hrefMontarDeBandeja(base), "/zona-traductor/caso/c1#presupuesto");
  assert.equal(hrefMontarDeBandeja({ ...base, casoId: null, lecturaOn: true }), "/zona-traductor/lectura?session=exp%3AEXP-ABC234");
  assert.equal(hrefMontarDeBandeja({ ...base, fichaOn: false }), "/zona-traductor/presupuesto?inbox=m1&exp=EXP-ABC234");
  assert.equal(hrefMontarDeBandeja({ ...base, exp: null }), "/zona-traductor/presupuesto?inbox=m1");
});

test("ficha del caso para montar: CASO_PRESUPUESTO=on y la mesa sin apagar (MESA_V2=off manda a la ficha antigua, sin constructor)", async () => {
  const { fichaPresupuestoOn } = await import("../../lib/lectura-constructor/flag.ts");
  assert.equal(fichaPresupuestoOn({ CASO_PRESUPUESTO: "on", MESA_V2: "on" }), true);
  assert.equal(fichaPresupuestoOn({ CASO_PRESUPUESTO: "on" }), true);
  assert.equal(fichaPresupuestoOn({ CASO_PRESUPUESTO: "on", MESA_V2: "off" }), false);
  assert.equal(fichaPresupuestoOn({ MESA_V2: "on" }), false);
});
