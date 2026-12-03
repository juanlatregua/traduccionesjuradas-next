import test from "node:test";
import assert from "node:assert/strict";
import { clientUploadAccess, fileLink, presignedUploadTokenOptions, PRESIGNED_UPLOAD_TTL_MS, putDocOptions } from "../../lib/blob-store.ts";
import { uploadFlowError } from "../../lib/doc-upload-flow.ts";
import { clientFileHref, entradaFileHref, isPrivateBlobUrl, staffFileHref } from "../../lib/blob-hosts.ts";
import { blobDownloadUrl } from "../../lib/blob-download-url.ts";
import { signFilePath, verifyFilePath, SIGNED_LINK_TTL_MS } from "../../lib/file-signed-link.ts";
import { authorizeFile, entradaOpen, fileResponse, rateLimitAfter, rateLimitBefore, type EntradaAccess, type FileProxyDeps } from "../../lib/file-proxy-auth.ts";

const PRIV_TOKEN = "vercel_blob_rw_PrivStore9_secret";
const PUB = "https://pubstore1.public.blob.vercel-storage.com/orders/R1/documentos/a-Xy.pdf";
const PRIV = "https://privstore9.private.blob.vercel-storage.com/orders/R1/documentos/a-Xy.pdf";
const SECRET = "test-secret";
const NOW = Date.parse("2026-12-03T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function withEnv(env: Record<string, string | undefined>, fn: () => void) {
  const prev: Record<string, string | undefined> = {};
  for (const k of Object.keys(env)) {
    prev[k] = process.env[k];
    if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
  }
  try {
    fn();
  } finally {
    for (const k of Object.keys(prev)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

const OFF = { BLOB_PRIVADO: undefined, BLOB_PRIVATE_READ_WRITE_TOKEN: undefined, BLOB_PRIVATE_STORE_ID: undefined };
const ON = { BLOB_PRIVADO: "on", BLOB_PRIVATE_READ_WRITE_TOKEN: PRIV_TOKEN, ORDER_TOKEN_SECRET: SECRET };

/* ----------------------------- apagado = como hoy ----------------------------- */

test("apagado: putDoc sube público con sufijo, como hoy", () => {
  assert.deepEqual(putDocOptions({ contentType: "application/pdf" }, {}), {
    contentType: "application/pdf",
    access: "public",
    addRandomSuffix: true,
  });
  assert.equal(putDocOptions({}, { BLOB_PRIVADO: "on" }).access, "public", "on sin tienda privada sigue en público");
});

test("apagado: subidas del navegador en público y enlaces públicos intactos", () => {
  assert.equal(clientUploadAccess({}), "public");
  withEnv(OFF, () => {
    for (const a of [
      { kind: "staff" },
      { kind: "client", reference: "R1", token: "t" },
      { kind: "collaborator", token: "c" },
      { kind: "quote", token: "q" },
      { kind: "entrada", token: "e" },
      { kind: "signed" },
    ] as const) {
      assert.equal(fileLink(PUB, a), PUB);
    }
  });
  assert.equal(staffFileHref(PUB), PUB);
  assert.equal(staffFileHref(null), null);
  assert.equal(clientFileHref(PUB, "R1", "t"), PUB);
  assert.equal(entradaFileHref(PUB, "tk"), PUB);
  assert.equal(blobDownloadUrl(PUB), `${PUB}?download=1`);
});

/* --------------------------------- encendido --------------------------------- */

test("encendido: putDoc sube privado a la tienda privada (token rw u OIDC)", () => {
  const rw = putDocOptions({ contentType: "application/pdf" }, { BLOB_PRIVADO: "on", BLOB_PRIVATE_READ_WRITE_TOKEN: PRIV_TOKEN });
  assert.equal(rw.access, "private");
  assert.equal(rw.addRandomSuffix, true);
  assert.equal(rw.token, PRIV_TOKEN);
  const oidc = putDocOptions({}, { BLOB_PRIVADO: "on", BLOB_PRIVATE_STORE_ID: "store_abc" });
  assert.equal(oidc.access, "private");
  assert.equal(oidc.storeId, "store_abc");
  assert.equal(oidc.token, undefined);
});

test("encendido: el navegador sube privado también solo con OIDC (sin token rw)", () => {
  assert.equal(clientUploadAccess({ BLOB_PRIVADO: "on", BLOB_PRIVATE_READ_WRITE_TOKEN: PRIV_TOKEN }), "private");
  assert.equal(clientUploadAccess({ BLOB_PRIVADO: "on", BLOB_PRIVATE_STORE_ID: "store_abc" }), "private");
});

test("prefirmado: la delegación es de UNA ruta, solo put, 1 h y con los mismos tipos y tope; OIDC por storeId", () => {
  const rules = { allowedContentTypes: ["application/pdf"], maximumSizeInBytes: 20 * 1024 * 1024 };
  const o = presignedUploadTokenOptions("entrada/1-a.pdf", rules, { BLOB_PRIVADO: "on", BLOB_PRIVATE_STORE_ID: "store_abc" }, NOW);
  assert.deepEqual(o, {
    pathname: "entrada/1-a.pdf",
    operations: ["put"],
    validUntil: NOW + PRESIGNED_UPLOAD_TTL_MS,
    allowedContentTypes: ["application/pdf"],
    maximumSizeInBytes: 20 * 1024 * 1024,
    storeId: "store_abc",
  });
  const rw = presignedUploadTokenOptions("x.pdf", rules, { BLOB_PRIVATE_READ_WRITE_TOKEN: PRIV_TOKEN }, NOW);
  assert.equal(rw.token, PRIV_TOKEN);
  assert.equal(rw.storeId, undefined);
});

test("flujo de subida: encendido rechaza el token público de siempre; apagado rechaza el prefirmado", () => {
  assert.equal(uploadFlowError("blob.generate-client-token", "public"), null);
  assert.equal(uploadFlowError("blob.upload-completed", "public"), null);
  assert.equal(uploadFlowError("blob.generate-presigned-url", "private"), null);
  assert.match(String(uploadFlowError("blob.generate-client-token", "private")), /Recarga/);
  assert.match(String(uploadFlowError("blob.generate-presigned-url", "public")), /Recarga/);
});

test("encendido: enlaces de pantalla de un blob privado van por el proxy", () => {
  assert.equal(isPrivateBlobUrl(PRIV), true);
  assert.equal(staffFileHref(PRIV), "/api/files/orders/R1/documentos/a-Xy.pdf");
  assert.equal(blobDownloadUrl(PRIV), "/api/files/orders/R1/documentos/a-Xy.pdf?download=1");
  assert.equal(clientFileHref(PRIV, "R1", "tk"), "/api/files/orders/R1/documentos/a-Xy.pdf?ref=R1&t=tk");
  assert.equal(clientFileHref(PRIV, "R1", ""), PRIV, "sin token no hay enlace de cliente");
  assert.equal(entradaFileHref(PRIV, "abc"), "/api/files/orders/R1/documentos/a-Xy.pdf?en=abc");
  withEnv(ON, () => {
    assert.equal(fileLink(PRIV, { kind: "entrada", token: "abc" }), "/api/files/orders/R1/documentos/a-Xy.pdf?en=abc");
  });
});

/* ------------------------------ firma de 14 días ------------------------------ */

const PATH = "orders/R1/documentos/a-Xy.pdf";

test("firma: válida dentro de los 14 días", () => {
  const { e, s } = signFilePath(PATH, SECRET, NOW);
  assert.equal(Number(e) * 1000, NOW + SIGNED_LINK_TTL_MS);
  assert.equal(verifyFilePath(PATH, e, s, SECRET, NOW), true);
  assert.equal(verifyFilePath(PATH, e, s, SECRET, NOW + 13 * DAY), true);
});

test("firma: caducada a los 14 días", () => {
  const { e, s } = signFilePath(PATH, SECRET, NOW);
  assert.equal(verifyFilePath(PATH, e, s, SECRET, NOW + 14 * DAY + 1000), false);
});

test("firma: manipulada (otra ruta, otra caducidad, otra firma, otro secreto) no vale", () => {
  const { e, s } = signFilePath(PATH, SECRET, NOW);
  assert.equal(verifyFilePath("orders/R2/documentos/b.pdf", e, s, SECRET, NOW), false);
  assert.equal(verifyFilePath(PATH, String(Number(e) + 86400), s, SECRET, NOW), false);
  assert.equal(verifyFilePath(PATH, e, s.replace(/^./, (c) => (c === "0" ? "1" : "0")), SECRET, NOW), false);
  assert.equal(verifyFilePath(PATH, e, s, "otro", NOW), false);
  assert.equal(verifyFilePath(PATH, e, s, "", NOW), false);
  assert.equal(verifyFilePath(PATH, "abc", s, SECRET, NOW), false);
  assert.equal(verifyFilePath(PATH, e, "zz", SECRET, NOW), false);
});

const ENTRADA: EntradaAccess = {
  id: "en1",
  estado: "abierta",
  emailVerifiedAt: null,
  createdAt: new Date(NOW - DAY),
  updatedAt: new Date(NOW - DAY),
};

function deps(over: Partial<FileProxyDeps> = {}): FileProxyDeps {
  return {
    isStaff: async () => false,
    verifyOrderToken: () => false,
    findOrderId: async () => null,
    findAssignment: async () => null,
    findQuote: async () => null,
    orderHasBlob: async () => false,
    quoteHasBlob: async () => false,
    blobIsKnown: async () => false,
    verifySigned: (p, e, s, now) => verifyFilePath(p, e, s, SECRET, now),
    findEntrada: async (tk) => (tk === "tk-entrada-123456789012" ? ENTRADA : null),
    entradaHasBlob: async (id, url) => id === "en1" && url === PRIV,
    ...over,
  };
}

test("lavori: fileLink «signed» da un enlace absoluto que el proxy abre 14 días y luego no", async () => {
  let link = "";
  withEnv({ ...ON, NEXT_PUBLIC_SITE_URL: "https://tj-preview.vercel.app", NEXTAUTH_URL: "http://localhost:3000" }, () => {
    link = fileLink(PRIV, { kind: "signed" }, { now: NOW });
    assert.equal(new URL(fileLink(PRIV, { kind: "signed" }, { base: "http://localhost:3000" })).origin, "https://www.traduccionesjuradas.net");
  });
  const u = new URL(link);
  assert.equal(u.origin, "https://www.traduccionesjuradas.net");
  assert.equal(u.pathname, `/api/files/${PATH}`);
  assert.deepEqual(await authorizeFile(PRIV, u.searchParams, deps(), new Date(NOW + DAY)), { ok: true, via: "signed" });
  assert.deepEqual(await authorizeFile(PRIV, u.searchParams, deps(), new Date(NOW + 15 * DAY)), { ok: false, status: 403 });
  const other = PRIV.replace("a-Xy.pdf", "otro.pdf");
  assert.deepEqual(await authorizeFile(other, u.searchParams, deps(), new Date(NOW + DAY)), { ok: false, status: 403 });
});

test("lavori: con el interruptor apagado y blob público viaja la URL tal cual", () => {
  withEnv({ ...OFF, ORDER_TOKEN_SECRET: SECRET }, () => {
    assert.equal(fileLink(PUB, { kind: "signed" }), PUB);
  });
});

test("puerta: el token de la entrada abre solo los archivos de su sesión", async () => {
  const ok = new URLSearchParams("en=tk-entrada-123456789012");
  assert.deepEqual(await authorizeFile(PRIV, ok, deps(), new Date(NOW)), { ok: true, via: "entrada" });
  assert.deepEqual(await authorizeFile(PRIV, new URLSearchParams("en=otro-token-1234567890"), deps(), new Date(NOW)), { ok: false, status: 403 });
  assert.deepEqual(await authorizeFile(PRIV.replace("a-Xy", "b"), ok, deps(), new Date(NOW)), { ok: false, status: 403 });
});

test("puerta: entrada sin verificar caducada (3 días) o cerrada hace más de 30 días no abre", async () => {
  const ok = new URLSearchParams("en=tk-entrada-123456789012");
  const at = (e: Partial<EntradaAccess>) => deps({ findEntrada: async () => ({ ...ENTRADA, ...e }) });
  assert.deepEqual(await authorizeFile(PRIV, ok, at({ createdAt: new Date(NOW - 4 * DAY) }), new Date(NOW)), { ok: false, status: 403 });
  assert.deepEqual(await authorizeFile(PRIV, ok, at({ createdAt: new Date(NOW - 4 * DAY), emailVerifiedAt: new Date(NOW - 4 * DAY) }), new Date(NOW)), { ok: true, via: "entrada" });
  assert.deepEqual(await authorizeFile(PRIV, ok, at({ estado: "confirmada", emailVerifiedAt: new Date(NOW - 40 * DAY), updatedAt: new Date(NOW - 31 * DAY) }), new Date(NOW)), { ok: false, status: 403 });
  assert.deepEqual(await authorizeFile(PRIV, ok, at({ estado: "sin_jurado", emailVerifiedAt: new Date(NOW - 40 * DAY), updatedAt: new Date(NOW - 31 * DAY) }), new Date(NOW)), { ok: false, status: 403 });
  assert.equal(entradaOpen({ ...ENTRADA, estado: "confirmada", emailVerifiedAt: new Date(NOW - 2 * DAY), updatedAt: new Date(NOW - 2 * DAY) }, new Date(NOW)), true);
  assert.deepEqual(await authorizeFile(PRIV, new URLSearchParams("en=corto"), deps(), new Date(NOW)), { ok: false, status: 403 });
});

test("tope por IP: firma válida no cuenta, firma que falla sí, el resto siempre antes", () => {
  const signed = new URLSearchParams("e=1&s=abc");
  assert.equal(rateLimitBefore(signed), false);
  assert.equal(rateLimitAfter(signed, { ok: true, via: "signed" }), false);
  assert.equal(rateLimitAfter(signed, { ok: false, status: 403 }), true);
  const client = new URLSearchParams("ref=R1&t=x");
  assert.equal(rateLimitBefore(client), true);
  assert.equal(rateLimitAfter(client, { ok: false, status: 403 }), false, "ya contó antes");
});

const blobOf = (type: string, body = "%PDF-1.4 bytes") =>
  new Response(body, { status: 200, headers: { "Content-Type": type, "Content-Length": String(body.length) } });

test("proxy: PDF e imagen inline, 200 con los bytes en streaming, sin CSP sandbox y con nosniff", async () => {
  for (const type of ["application/pdf", "image/png", "image/jpeg"]) {
    const r = fileResponse(blobOf(type), "a.pdf", false);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("location"), null, "nunca redirige al Blob");
    assert.equal(r.headers.get("content-security-policy"), null);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("content-type"), type);
    assert.match(String(r.headers.get("content-disposition")), /^inline;/);
    assert.ok(r.body instanceof ReadableStream);
    assert.equal(await r.text(), "%PDF-1.4 bytes");
  }
  assert.match(String(fileResponse(blobOf("application/pdf"), "a.pdf", true).headers.get("content-disposition")), /^attachment;/);
});

test("proxy: html, svg y otros se descargan con CSP sandbox", () => {
  for (const type of ["text/html", "image/svg+xml", "application/octet-stream"]) {
    const r = fileResponse(blobOf(type, "<svg/>"), "x", false);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-security-policy"), "sandbox");
    assert.equal(r.headers.get("content-type"), "application/octet-stream");
    assert.match(String(r.headers.get("content-disposition")), /^attachment;/);
  }
});
