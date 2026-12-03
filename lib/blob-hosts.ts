// Hosts de Vercel Blob que son NUESTROS (público de hoy y privado de la
// migración RGPD). Puro y client-safe: lo usan q-journey y blob-download-url.

export type BlobAccess = "public" | "private";
export type BlobTokens = { publicToken?: string | null; privateToken?: string | null };

const SUFFIX: Record<BlobAccess, string> = {
  public: ".public.blob.vercel-storage.com",
  private: ".private.blob.vercel-storage.com",
};

/**
 * Credencial de la tienda privada: token rw (BLOB_PRIVATE_READ_WRITE_TOKEN) o,
 * con OIDC, el id de la tienda (BLOB_PRIVATE_STORE_ID, lo crea la conexión de Vercel).
 */
export function privateBlobCred(env: Record<string, string | undefined> | undefined = typeof process !== "undefined" ? process.env : undefined): string | undefined {
  return env?.BLOB_PRIVATE_READ_WRITE_TOKEN || env?.BLOB_PRIVATE_STORE_ID || undefined;
}

function envTokens(): BlobTokens {
  return {
    publicToken: typeof process !== "undefined" ? process.env.BLOB_READ_WRITE_TOKEN : undefined,
    privateToken: privateBlobCred(),
  };
}

/** vercel_blob_rw_<storeId>_<secreto> o store_<storeId> → storeid (en minúsculas). */
export function blobStoreIdFromToken(token: string | null | undefined): string | null {
  const t = (token || "").trim();
  const m = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(t) || /^store_([A-Za-z0-9]+)$/.exec(t);
  return m ? m[1].toLowerCase() : null;
}

/** Host de la tienda del token: <storeid>.public|private.blob.vercel-storage.com. */
export function blobHostFromToken(token: string | null | undefined, access: BlobAccess = "public"): string | null {
  const id = blobStoreIdFromToken(token);
  return id ? `${id}${SUFFIX[access]}` : null;
}

function parseHttps(url: unknown): URL | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    return u;
  } catch {
    return null;
  }
}

export function blobAccessOfHost(hostname: string): BlobAccess | null {
  const h = hostname.toLowerCase();
  if (h.endsWith(SUFFIX.public)) return "public";
  if (h.endsWith(SUFFIX.private)) return "private";
  return null;
}

/**
 * ¿URL https de un Blob nuestro? Público: cualquier tienda pública de Vercel Blob
 * (lo de hoy). Privado: solo la tienda del token privado (el Blob privado de
 * lavori, p. ej., no es nuestro); sin token privado no se acepta ninguno.
 */
export function isOurBlobHost(url: unknown, tokens: BlobTokens = envTokens()): boolean {
  const u = parseHttps(url);
  if (!u) return false;
  const access = blobAccessOfHost(u.hostname);
  if (access === "public") return true;
  return access === "private" && isOurPrivateBlob(url, tokens.privateToken);
}

/** ¿URL de NUESTRA tienda exacta? Pública: la del token (sin id, el sufijo). Privada: la del token privado. */
export function isOwnStoreUrl(url: unknown, tokens: BlobTokens = envTokens()): boolean {
  const u = parseHttps(url);
  if (!u) return false;
  const access = blobAccessOfHost(u.hostname);
  if (access === "private") return isOurPrivateBlob(url, tokens.privateToken);
  if (access !== "public") return false;
  const host = blobHostFromToken(tokens.publicToken, "public");
  return host ? u.hostname.toLowerCase() === host : true;
}

/** ¿Está en la tienda PRIVADA del token privado (la que hay que leer con get)? */
export function isOurPrivateBlob(url: unknown, privateToken: string | null | undefined): boolean {
  const u = parseHttps(url);
  const host = blobHostFromToken(privateToken, "private");
  return !!u && !!host && u.hostname.toLowerCase() === host;
}

export const FILE_PROXY_PREFIX = "/api/files/";

/** Ruta del proxy /api/files para el pathname de un blob, con la credencial en el query. */
export function fileProxyPath(url: string, params: Record<string, string> = {}, base = ""): string {
  const u = new URL(url);
  const q = new URLSearchParams(params).toString();
  return `${base}${FILE_PROXY_PREFIX}${u.pathname.replace(/^\//, "")}${q ? `?${q}` : ""}`;
}

/**
 * Enlace de STAFF en pantallas (también cliente, sin env): un blob privado va por
 * el proxy con la sesión de staff; cualquier otra URL, tal cual.
 */
export function staffFileHref<T extends string | null | undefined>(url: T, download = false): T | string {
  if (!isPrivateBlobUrl(url)) return url;
  return fileProxyPath(url as string, download ? { download: "1" } : {});
}

/** Enlace del cliente en pantallas del navegador (token del pedido): blob privado → proxy; si no, tal cual. */
export function clientFileHref(url: string, reference: string, token: string | null | undefined): string {
  return isPrivateBlobUrl(url) && token ? fileProxyPath(url, { ref: reference, t: token }) : url;
}

/** Enlace de la puerta (token de la entrada): blob privado → proxy; si no, tal cual. */
export function entradaFileHref(url: string, token: string | null | undefined): string {
  return isPrivateBlobUrl(url) && token ? fileProxyPath(url, { en: token }) : url;
}

/** ¿URL de un blob privado (de cualquier tienda)? El navegador no puede abrirla directa. */
export function isPrivateBlobUrl(url: unknown): boolean {
  const u = parseHttps(url);
  return !!u && blobAccessOfHost(u.hostname) === "private";
}
