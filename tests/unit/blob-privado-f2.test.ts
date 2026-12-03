import test from "node:test";
import assert from "node:assert/strict";
import { clientUploadAccess, fileLink, putDocOptions } from "../../lib/blob-store.ts";
import { clientFileHref, entradaFileHref, isPrivateBlobUrl, staffFileHref } from "../../lib/blob-hosts.ts";
import { blobDownloadUrl } from "../../lib/blob-download-url.ts";
import { signFilePath, verifyFilePath, SIGNED_LINK_TTL_MS } from "../../lib/file-signed-link.ts";
import { authorizeFile, type FileProxyDeps } from "../../lib/file-proxy-auth.ts";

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

test("encendido: el navegador sube privado solo si hay token rw de la tienda privada", () => {
  assert.equal(clientUploadAccess({ BLOB_PRIVADO: "on", BLOB_PRIVATE_READ_WRITE_TOKEN: PRIV_TOKEN }), "private");
  assert.equal(clientUploadAccess({ BLOB_PRIVADO: "on", BLOB_PRIVATE_STORE_ID: "store_abc" }), "public");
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
    entradaHasBlob: async (tk, url) => tk === "tk-entrada-123456789012" && url === PRIV,
    ...over,
  };
}

test("lavori: fileLink «signed» da un enlace absoluto que el proxy abre 14 días y luego no", async () => {
  let link = "";
  withEnv({ ...ON, NEXT_PUBLIC_SITE_URL: "https://www.traduccionesjuradas.net" }, () => {
    link = fileLink(PRIV, { kind: "signed" }, { now: NOW });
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
