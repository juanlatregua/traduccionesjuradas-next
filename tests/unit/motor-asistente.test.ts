import test from "node:test";
import assert from "node:assert/strict";
import { bodyHash, checkAuth, checkHeaders, esRechazo, hostsPermitidos, parseBody, type Peticion } from "../../lib/motor-asistente/peticion.ts";
import { caducaEn, caducada, cifrar, claveResultado, descifrar, RESULTADO_TTL_MS } from "../../lib/motor-asistente/cifrado.ts";
import { CUPO, decidirCupo, inicioDelDia, segundosHastaMañana } from "../../lib/motor-asistente/cupos.ts";
import { errorDeLectura, origenDeArchivos, respuestaCliente, resumenDe, salidaDeLectura } from "../../lib/motor-asistente/salida.ts";

process.env.MOTOR_ASISTENTE_HOSTS = "blob.lavori.es,x.es";
const M = "0123456789abcdef0123456789abcdef";
const URL_OK = "https://blob.lavori.es/privado/acta.pdf?firma=abc";
const body = (extra: Record<string, unknown> = {}) => JSON.stringify({ archivos: [{ url: URL_OK, nombre: "acta.pdf", tipo: "application/pdf" }], par: { destino: "es" }, idiomaCliente: "fr", agenda: null, ...extra });
const ok = (raw: string) => {
  const p = parseBody(raw);
  assert.ok(!esRechazo(p), JSON.stringify(p));
  return p as Peticion;
};
const status = (raw: string) => {
  const p = parseBody(raw);
  return esRechazo(p) ? p.status : 200;
};

test("auth: sin secreto 503, bearer distinto 401, bearer correcto pasa", () => {
  assert.equal(checkAuth("Bearer x", undefined)?.status, 503);
  assert.equal(checkAuth(null, "s3cr3t")?.status, 401);
  assert.equal(checkAuth("Bearer otro", "s3cr3t")?.status, 401);
  assert.equal(checkAuth("s3cr3t", "s3cr3t")?.status, 401);
  assert.equal(checkAuth("Bearer s3cr3t", "s3cr3t"), null);
  assert.equal(checkAuth("Bearer nuevo", ["s3cr3t", "nuevo"]), null);
  assert.equal(checkAuth("Bearer s3cr3t", ["s3cr3t", undefined]), null);
  assert.equal(checkAuth("Bearer x", [undefined, undefined])?.status, 503);
});

test("hosts: por defecto solo el blob privado de lavori en fra1", () => {
  const env = process.env.MOTOR_ASISTENTE_HOSTS;
  delete process.env.MOTOR_ASISTENTE_HOSTS;
  assert.deepEqual([...hostsPermitidos()], ["wn84khe0mbw27abc.private.blob.vercel-storage.com"]);
  process.env.MOTOR_ASISTENTE_HOSTS = env;
  assert.deepEqual([...hostsPermitidos("a.es, B.es")], ["a.es", "b.es"]);
  assert.equal(status(JSON.stringify({ archivos: [{ url: "https://otro.example/a.pdf" }] })), 400);
});

test("cabeceras: X-Lavori-Miembro e Idempotency-Key obligatorias", () => {
  const h = (m: Record<string, string>) => (n: string) => m[n] ?? null;
  assert.equal((checkHeaders(h({ "idempotency-key": "1234567890" })) as { status: number }).status, 400);
  assert.equal((checkHeaders(h({ "x-lavori-miembro": M })) as { status: number }).status, 400);
  assert.equal((checkHeaders(h({ "x-lavori-miembro": "m1", "idempotency-key": "1234567890" })) as { status: number }).status, 400);
  assert.equal((checkHeaders(h({ "x-lavori-miembro": M.toUpperCase(), "idempotency-key": "1234567890" })) as { status: number }).status, 400);
  assert.equal((checkHeaders(h({ "x-lavori-miembro": "m 1", "idempotency-key": "1234567890" })) as { status: number }).status, 400);
  assert.deepEqual(checkHeaders(h({ "x-lavori-miembro": M, "idempotency-key": "6f1c2d3e-aaaa" })), { miembroId: M, idempotencyKey: "6f1c2d3e-aaaa" });
  assert.deepEqual(checkHeaders(h({ "x-lavori-miembro": M }), { idempotencia: false }), { miembroId: M, idempotencyKey: "" });
});

test("cuerpo: un campo tarifa, en cualquier nivel, es 400", () => {
  assert.equal(status(body({ tarifa: { porPagina: 30 } })), 400);
  assert.equal(status(JSON.stringify({ archivos: [{ url: URL_OK, tarifa: 1 }] })), 400);
  assert.equal(status(body({ par: { destino: "es", Tarifa: 2 } })), 400);
});

test("cuerpo: JSON, URLs https públicas, idiomas, texto, agenda", () => {
  assert.equal(status("{no json"), 400);
  assert.equal(status("[]"), 400);
  assert.equal(status(JSON.stringify({ archivos: [] })), 400);
  for (const url of ["http://x.es/a.pdf", "https://localhost/a.pdf", "https://127.0.0.1/a.pdf", "https://[::1]/a.pdf", "https://u:p@x.es/a.pdf", "ftp://x.es/a"]) {
    assert.equal(status(JSON.stringify({ archivos: [{ url }] })), 400, url);
  }
  assert.equal(status(body({ par: { destino: "español" } })), 400);
  assert.equal(status(body({ idiomaCliente: "FRA" })), 400);
  assert.equal(status(body({ texto: "x".repeat(2001) })), 400);
  assert.equal(status(body({ agenda: { lunes: 1 } })), 400);
  assert.equal(status(body({ archivos: [{ url: URL_OK, sha256: "zz" }] })), 400);
  const p = ok(body({ texto: "  lo necesito para el viernes  ", par: { origen: "FR", destino: "es" } }));
  assert.deepEqual(p.par, { origen: "fr", destino: "es" });
  assert.equal(p.texto, "lo necesito para el viernes");
  assert.equal(p.idiomaCliente, "fr");
  assert.equal(ok(JSON.stringify({ archivos: [{ url: URL_OK }] })).idiomaCliente, "es");
});

test("cuerpo: límites → 413 con el límite superado", () => {
  const archivos = Array.from({ length: 41 }, (_, i) => ({ url: `https://x.es/${i}.pdf` }));
  const r = parseBody(JSON.stringify({ archivos }));
  assert.ok(esRechazo(r));
  assert.equal(r.status, 413);
  assert.equal(r.limite, "archivos");
  assert.equal(r.max, 40);
  assert.equal(r.actual, 41);
  assert.equal(status(body({ texto: "x".repeat(300 * 1024) })), 413);
});

test("cuerpo: nombres por defecto desde la URL y nunca repetidos", () => {
  const p = ok(JSON.stringify({ archivos: [{ url: "https://x.es/a/acta%201.pdf?f=1" }, { url: "https://x.es/b/acta%201.pdf" }, { url: URL_OK, nombre: "acta 1.pdf" }] }));
  assert.deepEqual(p.archivos.map((a) => a.nombre), ["acta 1.pdf", "acta 1.pdf (2)", "acta 1.pdf (3)"]);
});

test("idempotencia: la huella no cambia al volver a firmar las URLs y sí al cambiar el cuerpo", () => {
  const a = ok(body());
  const b = ok(body({ archivos: [{ url: "https://blob.lavori.es/privado/acta.pdf?firma=otra", nombre: "acta.pdf", tipo: "application/pdf" }] }));
  const c = ok(body({ texto: "otro" }));
  assert.equal(bodyHash(a), bodyHash(b));
  assert.notEqual(bodyHash(a), bodyHash(c));
});

test("cifrado: ida y vuelta; otra fila, otra clave o un byte cambiado no descifran", () => {
  const key = claveResultado("secreto-del-asistente");
  const data = { resultado: { lineas: [{ titular: "Jean Dupont" }] } };
  const blob = cifrar(data, key, "fila1");
  assert.ok(!Buffer.from(blob).toString("utf8").includes("Dupont"));
  assert.deepEqual(descifrar(blob, key, "fila1"), data);
  assert.throws(() => descifrar(blob, key, "fila2"));
  assert.throws(() => descifrar(blob, claveResultado("otro"), "fila1"));
  const tampered = Buffer.from(blob);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => descifrar(tampered, key, "fila1"));
  assert.notDeepEqual(Buffer.from(cifrar(data, key, "fila1")), Buffer.from(blob));
});

test("caducidad: 50 minutos exactos", () => {
  const created = new Date("2026-12-07T10:00:00Z");
  const exp = caducaEn(created);
  assert.equal(exp.getTime() - created.getTime(), RESULTADO_TTL_MS);
  assert.equal(caducada(exp, new Date("2026-12-07T10:49:59Z")), false);
  assert.equal(caducada(exp, new Date("2026-12-07T10:50:00Z")), true);
});

test("cupos: 3 simultáneas, 60/día por miembro, 300/día en total, con Retry-After", () => {
  const now = new Date("2026-12-07T22:00:00Z");
  assert.equal(decidirCupo({ activasMiembro: 2, hoyMiembro: 59, hoyTotal: 299 }, now), null);
  const sim = decidirCupo({ activasMiembro: CUPO.simultaneas, hoyMiembro: 0, hoyTotal: 0 }, now);
  assert.equal(sim?.status, 429);
  assert.ok(sim!.retryAfter > 0 && sim!.retryAfter < 60);
  assert.equal(decidirCupo({ activasMiembro: 0, hoyMiembro: 60, hoyTotal: 60 }, now)?.retryAfter, 7200);
  assert.equal(decidirCupo({ activasMiembro: 0, hoyMiembro: 1, hoyTotal: 300 }, now)?.retryAfter, 7200);
  assert.equal(inicioDelDia(now).toISOString(), "2026-12-07T00:00:00.000Z");
  assert.equal(segundosHastaMañana(new Date("2026-12-07T23:59:59.500Z")), 1);
});

const parts = (...ps: [number, number][]) => ps.map(([fileIndex, page]) => ({ fileIndex, page }));
const doc = (over: Record<string, unknown>) => ({
  id: "D1", type: "birth_certificate", category: "civil_registry", typeLabelEs: "Certificado literal de nacimiento", holder: "Jean Dupont", issuingCountry: "FR",
  sourceLang: "fr", parts: parts([1, 1]), annexes: [], apostille: null, declaredPages: null, missingPages: [], legibility: "good", estimatedWords: 180,
  hasTables: false, hasHandwriting: false, isBilingualDuplicate: false, confidence: 0.95, groupingReason: "", pageCount: 1, words: 180, wordsBasis: "exact", ...over,
});
const meter = { attempts: 1, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, usages: [{ model: "claude-opus-5-5", input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }], cost: { usd: 0.1, eurCents: 9, unpricedModels: [] }, ms: 16000, servedBy: ["claude-opus-5-5"] };
const fakeReading = (over: { questions?: unknown[]; deadline?: string | null; reasons?: unknown[] } = {}) => {
  const documents = [
    doc({}),
    doc({ id: "D2", type: "power_of_attorney", typeLabelEs: "Poder notarial n.º 123", holder: null, parts: parts([2, 1], [2, 2]), pageCount: 2, words: 900, apostille: { parts: parts([2, 3]), onDocumentPage: false, number: "AP-77", matchedBy: "apostille_names_document" } }),
  ];
  return {
    status: "ok",
    batch: {
      files: [{ index: 1, name: "acta.pdf" }, { index: 2, name: "pack.zip › poder.pdf" }, { index: 3, name: "pack.zip › pago.jpg" }],
      duplicateFiles: [{ name: "acta copia.pdf", sha256: "x", exactDuplicateOf: 1 }],
      skipped: [{ name: "pack.zip › notas.docx", reasonEs: "documento de Word/Office" }],
      pages: [...parts([1, 1], [2, 1], [2, 2], [2, 3], [3, 1])],
      requestBytes: 1,
    },
    reading: {
      documents,
      notToTranslate: [{ parts: parts([3, 1]), kind: "payment_proof", reason: "justificante de pago" }],
      duplicates: [],
      instructions: null,
      targetLang: "es",
      targetLangBasis: "stated_by_client",
      deadline: over.deadline === undefined ? null : over.deadline,
      clientLang: "fr",
      questions: over.questions ?? [{ kind: "missing_documents", aboutParts: [], aboutDocumentId: null, textEs: "Vous annoncez deux documents de plus : pouvez-vous les envoyer ?" }],
    },
    documents,
    assessment: {
      clean: false,
      reasons: over.reasons ?? [
        { code: "pair_without_tariff", detail: "par fr→es", documentId: "D2" },
        { code: "long_document", detail: "3 páginas", documentId: "D2" },
        { code: "questions", detail: "1 pregunta(s) pendientes" },
        { code: "not_to_translate", detail: "1 página(s) marcadas como «no se traduce»" },
      ],
    },
    ...meter,
  } as never;
};
const ctx = { nombres: ["acta.pdf", "pack.zip", "acta copia.pdf"], par: { origen: null, destino: "es" }, idiomaCliente: "fr" };

test("origen de archivos: índice de la petición (base 0) y entrada del ZIP", () => {
  const m = origenDeArchivos([{ index: 1, name: "acta.pdf" }, { index: 2, name: "pack.zip › poder.pdf" }], ["acta.pdf", "pack.zip"]);
  assert.deepEqual(m.get(1), { archivo: 0 });
  assert.deepEqual(m.get(2), { archivo: 1, entrada: "poder.pdf" });
});

test("salida: Reading → formato §4, sin campos de precio", () => {
  const s = salidaDeLectura(fakeReading(), ctx);
  assert.equal(s.lineas.length, 2);
  assert.deepEqual(s.lineas[0], {
    documentoId: "D1", tipo: "birth_certificate", etiqueta: "Certificado literal de nacimiento", titular: "Jean Dupont", paginas: 1, palabras: 180,
    archivos: [{ archivo: 0, pagina: 1 }], par: "FR>ES", apostilla: { presente: false, numero: null }, duda: null,
  });
  assert.equal(s.lineas[1].etiqueta, "Poder notarial");
  assert.deepEqual(s.lineas[1].apostilla, { presente: true, numero: "AP-77" });
  assert.deepEqual(s.lineas[1].archivos, [{ archivo: 1, pagina: 1, entrada: "poder.pdf" }, { archivo: 1, pagina: 2, entrada: "poder.pdf" }, { archivo: 1, pagina: 3, entrada: "poder.pdf" }]);
  assert.deepEqual(s.noTraducir, [{ archivos: [{ archivo: 1, pagina: 1, entrada: "pago.jpg" }], motivo: "justificante de pago" }]);
  assert.deepEqual(s.duplicados, [{ archivos: [{ archivo: 2, pagina: null }], duplicadoDe: "D1" }]);
  assert.deepEqual(s.dudas, [{ tipo: "missing_documents", documentoId: null, texto: "Vous annoncez deux documents de plus : pouvez-vous les envoyer ?" }]);
  assert.deepEqual(s.plazo, { fechaCliente: null, propuesto: null });
  assert.deepEqual(s.lectura, { costeCents: 9, ms: 16000, modelo: "claude-opus-5-5" });
  assert.ok(!/precio|price|cents"|tarifa|importe/i.test(JSON.stringify(s.lineas)));
  assert.ok(!("precio" in s) && !("total" in s));
});

test("salida: frenar con dudas, páginas apartadas y archivos sin abrir; los motivos de la tarifa de tj.net no frenan", () => {
  const s = salidaDeLectura(fakeReading(), ctx);
  assert.equal(s.frenar, true);
  assert.ok(s.motivosFreno.some((m) => m.startsWith("duda missing_documents")));
  assert.ok(s.motivosFreno.some((m) => m.includes("no se traduce")));
  assert.ok(s.motivosFreno.some((m) => m.includes("notas.docx")));
  assert.ok(!s.motivosFreno.some((m) => m.includes("par fr→es") || m.includes("3 páginas")));
  const limpio = salidaDeLectura(fakeReading({ questions: [], reasons: [{ code: "pair_without_tariff", detail: "x", documentId: "D1" }] }), { ...ctx });
  assert.equal(limpio.motivosFreno.length, 1);
  const sinSkipped = fakeReading({ questions: [], reasons: [{ code: "pair_without_tariff", detail: "x", documentId: "D1" }] }) as { batch: { skipped: unknown[] } };
  sinSkipped.batch.skipped = [];
  const s2 = salidaDeLectura(sinSkipped as never, ctx);
  assert.equal(s2.frenar, false);
  assert.deepEqual(s2.motivosFreno, []);
});

test("respuestaCliente: idioma del cliente, documentos, dudas, fecha y marcador, sin marcas", () => {
  const fr = salidaDeLectura(fakeReading(), ctx).respuestaCliente;
  assert.equal(fr.idioma, "fr");
  assert.match(fr.texto, /\{\{PRESUPUESTO\}\}/);
  assert.match(fr.texto, /Acte de naissance \(Jean Dupont\): 1 page/);
  assert.match(fr.texto, /Procuration: 2 pages, avec apostille/);
  assert.match(fr.texto, /Vous annoncez deux documents/);
  assert.match(fr.texto, /Pour quelle date/);
  assert.ok(!/lavori|traduccionesjuradas|tj\.net/i.test(fr.texto + fr.asunto));

  const es = salidaDeLectura(fakeReading({ deadline: "2026-12-12", questions: [] }), { ...ctx, idiomaCliente: "de" }).respuestaCliente;
  assert.equal(es.idioma, "es");
  assert.match(es.texto, /Certificado literal de nacimiento \(Jean Dupont\): 1 página/);
  assert.match(es.texto, /12\/12\/2026/);
  assert.ok(!/¿Para qué fecha/.test(es.texto));
  assert.ok(!/aclare/.test(es.texto));

  const en = respuestaCliente("en", [], [], null);
  assert.match(en.texto, /not found any document/);
  assert.match(en.texto, /\{\{PRESUPUESTO\}\}/);
  assert.match(en.texto, /By what date/);
});

test("errores: límites, ilegible, ocupado y fallos del modelo, en español", () => {
  assert.deepEqual(errorDeLectura({ status: "too_large", limit: "pages", max: 100, actual: 130, reasonEs: "más de 100 páginas" }), { codigo: "demasiado_grande", motivo: "más de 100 páginas", limite: "paginas", max: 100, actual: 130 });
  assert.equal(errorDeLectura({ status: "empty", reasonEs: "Nada legible.", skipped: [{ name: "a.pdf", reasonEs: "PDF con contraseña" }] }).codigo, "ilegible");
  assert.equal(errorDeLectura({ status: "busy", retryable: true, attempt: 3, maxRetries: 2, reasonEs: "ocupado" }).codigo, "ocupado");
  assert.equal(errorDeLectura({ status: "error", error: { kind: "timeout", httpStatus: null, message: "x" } } as never).codigo, "timeout");
  assert.equal(errorDeLectura({ status: "refused", category: null, explanation: null } as never).codigo, "fallo_lectura");
});

test("resumen de uso: solo cifras", () => {
  assert.deepEqual(resumenDe(fakeReading()), { paginas: 5, documentos: 2, costCents: 9, ms: 16000 });
  assert.deepEqual(resumenDe({ status: "too_large", limit: "files", max: 40, actual: 41, reasonEs: "x" }), { paginas: null, documentos: null, costCents: null, ms: null });
});

test("uso: a los 90 días solo quedan totales por mes, sin miembro", async () => {
  const { totalesPorMes } = await import("../../lib/motor-asistente/uso.ts");
  const t = totalesPorMes([
    { createdAt: new Date("2026-09-01T10:00:00Z"), estado: "listo", costCents: 9, ms: 1000 },
    { createdAt: new Date("2026-09-30T23:00:00Z"), estado: "error", costCents: null, ms: 500 },
    { createdAt: new Date("2026-10-02T10:00:00Z"), estado: "listo", costCents: 7, ms: 2000 },
  ]);
  assert.deepEqual(t, [
    { mes: "2026-09", lecturas: 1, errores: 1, costCents: 9, ms: 1500 },
    { mes: "2026-10", lecturas: 1, errores: 0, costCents: 7, ms: 2000 },
  ]);
  assert.ok(t.every((x) => !("miembroId" in x)));
});
