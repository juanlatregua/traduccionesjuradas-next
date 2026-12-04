import test from "node:test";
import assert from "node:assert/strict";
import { revisarEntrega, revisorEntregasOn, type EntregaLeida } from "../../lib/revisor-entregas-math.ts";

const FIRMA = "Juan Silva Moreno, Traductor-Intérprete Jurado de francés nombrado por el MAEC, n.º 3850, certifica que la presente traducción es fiel.";
const cuerpo = (nombre: string) =>
  `Certificado de nacimiento. Que en el registro civil de la ciudad consta que ${nombre} nació en el año de mil novecientos noventa, hijo de los señores que figuran en el acta y con domicilio en la calle principal del municipio. Se expide el presente para los fines que sean necesarios con el sello de la oficina. ${FIRMA}`;
const ent = (nombre: string, texto: string | null, sha = nombre): EntregaLeida => ({ nombre, sha256: sha, texto, paginas: 1 });
const base = { titulares: [] as string[], documentosEncargados: null, paginasEncargadas: null, idiomaDestino: "es" };

test("copia exacta por hash", () => {
  const d = revisarEntrega({ ...base, entrega: ent("lalia.pdf", cuerpo("Lalia Cruz"), "h1"), otras: [ent("liam.pdf", cuerpo("Liam Cruz"), "h1")] });
  assert.equal(d.estado, "avisos");
  assert.match(d.avisos[0], /copia de liam\.pdf/);
});

test("copia con otro nombre y otro hash: mismo texto", () => {
  const t = cuerpo("Liam Cruz");
  const d = revisarEntrega({ ...base, entrega: ent("lalia.pdf", t, "a"), otras: [ent("liam.pdf", t, "b")] });
  assert.match(d.avisos.join("|"), /copia de liam\.pdf \(mismo texto/);
});

test("titular ausente", () => {
  const d = revisarEntrega({ ...base, titulares: ["Lalia Fernández Ruiz"], entrega: ent("a.pdf", cuerpo("Liam Cruz")), otras: [] });
  assert.match(d.avisos.join("|"), /Titular «Lalia Fernández Ruiz»/);
});

test("idioma equivocado", () => {
  const en = "Birth certificate. This is to certify that the person named in the record was born in the year nineteen ninety to the parents who are listed in the act and with the address of the main street of the town. It is issued for all purposes that may be required with the seal of the office. Sworn Translator MAEC no. 3850.";
  const d = revisarEntrega({ ...base, entrega: ent("a.pdf", en), otras: [] });
  assert.match(d.avisos.join("|"), /Idioma: el texto parece estar en EN/);
});

test("falta firma", () => {
  const sin = cuerpo("Liam Cruz").replace(FIRMA, "");
  const d = revisarEntrega({ ...base, entrega: ent("a.pdf", sin), otras: [] });
  assert.match(d.avisos.join("|"), /Falta la fórmula/);
});

test("faltan documentos", () => {
  const d = revisarEntrega({ ...base, documentosEncargados: 2, entrega: ent("a.pdf", cuerpo("Liam Cruz")), otras: [] });
  assert.match(d.avisos.join("|"), /1 de 2 documentos/);
});

test("sin texto: no he podido leerla y no bloquea", () => {
  const d = revisarEntrega({ ...base, entrega: ent("a.pdf", null), otras: [] });
  assert.equal(d.estado, "no_leida");
  assert.match(d.notas[0], /No he podido leerla/);
});

test("todo correcto", () => {
  const d = revisarEntrega({
    ...base,
    titulares: ["Liam Cruz"],
    documentosEncargados: 2,
    entrega: ent("liam.pdf", cuerpo("Liam Cruz")),
    otras: [ent("lalia.pdf", cuerpo("Lalia Pérez"))],
  });
  assert.deepEqual(d, { estado: "ok", avisos: [], notas: [] });
});

test("interruptor off por defecto", () => {
  assert.equal(revisorEntregasOn({}), false);
  assert.equal(revisorEntregasOn({ REVISOR_ENTREGAS: "on" }), true);
});
