// Única puerta de escritura/lectura de documentos en Vercel Blob durante el paso
// a privado (RGPD). Con BLOB_PRIVADO apagado todo se comporta como hoy: put
// público con sufijo aleatorio y fetch directo de la URL.
// Sin alias "@/": lo importan módulos que se prueban con node --test.

import { del, get, head, issueSignedToken, put, type HeadBlobResult, type IssueSignedTokenOptions, type IssuedSignedToken, type PutBlobResult, type PutCommandOptions } from "@vercel/blob";
import { fileProxyPath, isOurPrivateBlob, privateBlobCred } from "./blob-hosts.ts";
import { signFilePath, SIGNED_LINK_TTL_MS } from "./file-signed-link.ts";

export { isOurBlobHost, isOwnStoreUrl, isOurPrivateBlob, FILE_PROXY_PREFIX, staffFileHref } from "./blob-hosts.ts";

type Env = Record<string, string | undefined>;

export function blobPrivadoOn(env: Env = process.env): boolean {
  if (env.BLOB_PRIVADO !== "on") return false;
  if (!privateBlobCred(env)) {
    console.error("[blob-store] BLOB_PRIVADO=on sin BLOB_PRIVATE_STORE_ID ni BLOB_PRIVATE_READ_WRITE_TOKEN: sigo en público");
    return false;
  }
  return true;
}

/** Token rw si lo hay; si no, OIDC con el id de la tienda (nunca BLOB_STORE_ID global: desviaría lo público). */
function privateAuth(): { token: string } | { storeId: string } {
  const t = process.env.BLOB_PRIVATE_READ_WRITE_TOKEN;
  return t ? { token: t } : { storeId: process.env.BLOB_PRIVATE_STORE_ID as string };
}

const isPrivate = (url: string) => isOurPrivateBlob(url, privateBlobCred());

/** Credencial de la tienda privada para list() y similares; null si no está configurada. */
export function privateStoreAuth(): { token: string } | { storeId: string } | null {
  return privateBlobCred() ? privateAuth() : null;
}

type PutBody = Parameters<typeof put>[1];
export type PutDocOptions = Omit<PutCommandOptions, "access" | "token" | "addRandomSuffix">;

export function putDocOptions(opts: PutDocOptions = {}, env: Env = process.env): PutCommandOptions {
  if (blobPrivadoOn(env)) {
    const t = env.BLOB_PRIVATE_READ_WRITE_TOKEN;
    return { ...opts, access: "private", addRandomSuffix: true, ...(t ? { token: t } : { storeId: env.BLOB_PRIVATE_STORE_ID as string }) };
  }
  return { ...opts, access: "public", addRandomSuffix: true };
}

export async function putDoc(pathname: string, body: PutBody, opts: PutDocOptions = {}): Promise<PutBlobResult> {
  const options = putDocOptions(opts);
  // 7-dic-2026: un script local (sin BLOB_PRIVADO en .env.local) subió 6 justificantes bancarios en público.
  // Fuera de Vercel no se sube nada en público: mejor un error que un documento de cliente abierto.
  if (options.access === "public" && process.env.VERCEL !== "1") {
    throw new Error("[blob-store] subida en PÚBLICO fuera de Vercel: pon BLOB_PRIVADO=on y BLOB_PRIVATE_STORE_ID en .env.local y refresca el OIDC con `vercel env pull` (RGPD).");
  }
  return put(pathname, body, options);
}

/** head() con la credencial de la tienda de la URL. */
export function headDoc(url: string): Promise<HeadBlobResult> {
  return isPrivate(url) ? head(url, privateAuth()) : head(url);
}

/** del() con la credencial de la tienda de la URL. */
export function delDoc(url: string): Promise<void> {
  return isPrivate(url) ? del(url, privateAuth()) : del(url);
}

/**
 * Subidas directas del navegador: apagado → handleUpload público de siempre;
 * encendido → flujo prefirmado (uploadPresigned + issueSignedToken), que funciona
 * con OIDC (BLOB_PRIVATE_STORE_ID) sin token rw.
 */
export function clientUploadAccess(env: Env = process.env): "public" | "private" {
  return blobPrivadoOn(env) ? "private" : "public";
}

export type UploadRules = { allowedContentTypes: string[]; maximumSizeInBytes: number };

export const PRESIGNED_UPLOAD_TTL_MS = 60 * 60 * 1000;

/** Delegación de subida a UNA ruta de la tienda privada, con los mismos tipos y tope. */
export function presignedUploadTokenOptions(
  pathname: string,
  rules: UploadRules,
  env: Env = process.env,
  now = Date.now()
): IssueSignedTokenOptions {
  const t = env.BLOB_PRIVATE_READ_WRITE_TOKEN;
  return {
    pathname,
    operations: ["put"],
    validUntil: now + PRESIGNED_UPLOAD_TTL_MS,
    allowedContentTypes: rules.allowedContentTypes,
    maximumSizeInBytes: rules.maximumSizeInBytes,
    ...(t ? { token: t } : { storeId: env.BLOB_PRIVATE_STORE_ID as string }),
  };
}

export function issuePrivateUploadToken(pathname: string, rules: UploadRules): Promise<IssuedSignedToken> {
  return issueSignedToken(presignedUploadTokenOptions(pathname, rules));
}

/**
 * Lee un blob en el servidor como Response. Tienda privada nuestra → get con el
 * token privado; cualquier otra URL → fetch tal cual (comportamiento de hoy).
 */
export async function readBlob(url: string, init?: RequestInit): Promise<Response> {
  if (!isPrivate(url)) return fetch(url, init);
  try {
    const r = await get(url, {
      access: "private",
      ...privateAuth(),
      useCache: false,
      abortSignal: init?.signal ?? undefined,
    });
    if (!r || r.statusCode !== 200) return new Response(null, { status: 404 });
    const headers = new Headers({ "Content-Type": r.blob.contentType || "application/octet-stream" });
    if (Number.isFinite(r.blob.size)) headers.set("Content-Length", String(r.blob.size));
    if (init?.method === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(r.stream, { status: 200, headers });
  } catch (e) {
    console.error("[blob-store] get privado falló", (e as Error)?.message);
    return new Response(null, { status: 502 });
  }
}

export type FileAudience =
  | { kind: "staff" }
  | { kind: "client"; reference: string; token: string }
  | { kind: "collaborator"; token: string }
  | { kind: "quote"; token: string }
  | { kind: "entrada"; token: string }
  | { kind: "signed"; ttlMs?: number };

export function siteBase(env: Env = process.env): string {
  return (env.NEXT_PUBLIC_SITE_URL || "https://www.traduccionesjuradas.net").replace(/\/$/, "");
}

// lavori filtra el host y rechaza cualquier 3xx (el apex redirige a www): el enlace
// firmado va SIEMPRE a www, nunca a una preview ni a localhost.
export const SIGNED_LINK_BASE = "https://www.traduccionesjuradas.net";

/**
 * Enlace a un documento: blob público (o ajeno) → la URL tal cual; blob de nuestra
 * tienda privada → el proxy autorizado (aunque luego se apague el interruptor).
 * «signed» (máquinas, p. ej. lavori): absoluto, HMAC y caducidad (14 días).
 */
export function fileLink(
  url: string,
  audiencia: FileAudience,
  opts: { download?: boolean; base?: string; now?: number } = {}
): string {
  if (!isPrivate(url)) return url;
  const qs: Record<string, string> = {};
  if (audiencia.kind === "client") {
    qs.ref = audiencia.reference;
    qs.t = audiencia.token;
  } else if (audiencia.kind === "collaborator") {
    qs.a = audiencia.token;
  } else if (audiencia.kind === "quote") {
    qs.q = audiencia.token;
  } else if (audiencia.kind === "entrada") {
    qs.en = audiencia.token;
  } else if (audiencia.kind === "signed") {
    const secret = process.env.ORDER_TOKEN_SECRET || "";
    if (!secret) console.error("[blob-store] enlace firmado sin ORDER_TOKEN_SECRET: el proxy lo rechazará");
    const pathname = new URL(url).pathname.replace(/^\//, "");
    Object.assign(qs, signFilePath(pathname, secret, opts.now ?? Date.now(), audiencia.ttlMs ?? SIGNED_LINK_TTL_MS));
  }
  if (opts.download) qs.download = "1";
  const base = audiencia.kind === "signed" ? SIGNED_LINK_BASE : opts.base ?? "";
  return fileProxyPath(url, qs, base);
}
