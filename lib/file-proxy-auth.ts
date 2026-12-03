// Autorización del proxy /api/files/[...path] (blobs privados). Puro: las
// consultas llegan inyectadas para probarlo con node --test.
// Regla: la credencial abre SOLO lo que la BD ata a su pedido o presupuesto; el
// enlace firmado (?e&s, lavori) solo el pathname que firmó, hasta que caduca.

export type FileOrderScope = "client" | "collaborator";

export type FileProxyDeps = {
  isStaff: () => Promise<boolean>;
  verifyOrderToken: (reference: string, token: string) => boolean;
  findOrderId: (reference: string) => Promise<string | null>;
  findAssignment: (token: string) => Promise<{
    orderId: string;
    status: string;
    updatedAt: Date;
    deliveredFileUrl: string | null;
  } | null>;
  findQuote: (publicToken: string) => Promise<{ id: string; tokenExpiresAt: Date | null; deletedAt: Date | null } | null>;
  orderHasBlob: (orderId: string, url: string, scope: FileOrderScope) => Promise<boolean>;
  quoteHasBlob: (quoteId: string, url: string) => Promise<boolean>;
  blobIsKnown: (url: string) => Promise<boolean>;
  verifySigned: (pathname: string, e: string, s: string, now: number) => boolean;
  findEntrada: (token: string) => Promise<EntradaAccess | null>;
  entradaHasBlob: (entradaId: string, url: string) => Promise<boolean>;
};

export type EntradaAccess = { id: string; estado: string; emailVerifiedAt: Date | null; createdAt: Date; updatedAt: Date };

// Puerta: sin email verificado la entrada caduca a los 3 días (ENTRADA_ANON_DIAS,
// lib/entrada/caducar.ts); confirmada o sin jurado se cierra y su enlace vale 30 días más.
const ENTRADA_ANON_MS = 3 * 24 * 60 * 60 * 1000;
const ENTRADA_CLOSED = ["confirmada", "sin_jurado"];

export function entradaOpen(e: EntradaAccess, now = new Date()): boolean {
  if (!e.emailVerifiedAt && e.createdAt.getTime() < now.getTime() - ENTRADA_ANON_MS) return false;
  if (ENTRADA_CLOSED.includes(e.estado) && e.updatedAt.getTime() < now.getTime() - ASSIGNMENT_EXPIRY_MS) return false;
  return true;
}

export type FileAuth = { ok: true; via: "staff" | "client" | "collaborator" | "quote" | "signed" | "entrada" } | { ok: false; status: 401 | 403 };

// Mismo criterio que /api/encargo/[token]: cerrado hace más de 30 días, caducado.
const ASSIGNMENT_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

const DENY = { ok: false, status: 403 } as const;

export async function authorizeFile(
  url: string,
  params: URLSearchParams,
  deps: FileProxyDeps,
  now = new Date()
): Promise<FileAuth> {
  const ref = params.get("ref")?.trim() || "";
  const t = params.get("t")?.trim() || "";
  const a = params.get("a")?.trim() || "";
  const q = params.get("q")?.trim() || "";
  const s = params.get("s")?.trim() || "";

  if (s) {
    const pathname = new URL(url).pathname.replace(/^\//, "");
    const e = params.get("e")?.trim() || "";
    return deps.verifySigned(pathname, e, s, now.getTime()) ? { ok: true, via: "signed" } : DENY;
  }

  const en = params.get("en")?.trim() || "";
  if (en) {
    const e = /^[A-Za-z0-9_-]{20,64}$/.test(en) ? await deps.findEntrada(en) : null;
    if (!e || !entradaOpen(e, now)) return DENY;
    return (await deps.entradaHasBlob(e.id, url)) ? { ok: true, via: "entrada" } : DENY;
  }

  if (ref || t) {
    if (!ref || !t || !deps.verifyOrderToken(ref, t)) return DENY;
    const orderId = await deps.findOrderId(ref);
    if (!orderId || !(await deps.orderHasBlob(orderId, url, "client"))) return DENY;
    return { ok: true, via: "client" };
  }

  if (a) {
    const asg = await deps.findAssignment(a);
    if (!asg) return DENY;
    if (["DELIVERED", "REJECTED"].includes(asg.status) && asg.updatedAt.getTime() < now.getTime() - ASSIGNMENT_EXPIRY_MS) {
      return DENY;
    }
    const own = asg.deliveredFileUrl === url || (await deps.orderHasBlob(asg.orderId, url, "collaborator"));
    return own ? { ok: true, via: "collaborator" } : DENY;
  }

  if (q) {
    const quote = await deps.findQuote(q);
    if (!quote || quote.deletedAt) return DENY;
    if (quote.tokenExpiresAt && quote.tokenExpiresAt < now) return DENY;
    return (await deps.quoteHasBlob(quote.id, url)) ? { ok: true, via: "quote" } : DENY;
  }

  if (!(await deps.isStaff())) return { ok: false, status: 401 };
  return (await deps.blobIsKnown(url)) ? { ok: true, via: "staff" } : DENY;
}

/**
 * Ruta cruda del proxy (tal cual la escribió fileLink, sin decodificar) → URL del
 * blob privado. Rechaza vacíos, «.», «..», barras dobles, «\\» y escapes rotos.
 */
export function blobUrlFromProxyPath(rawPath: string, privateHost: string | null): string | null {
  if (!privateHost || !rawPath) return null;
  const segments = rawPath.split("/");
  for (const s of segments) {
    let d: string;
    try {
      d = decodeURIComponent(s);
    } catch {
      return null;
    }
    if (!d || d === "." || d === ".." || d.includes("/") || d.includes("\\")) return null;
  }
  return `https://${privateHost}/${rawPath}`;
}

/** Tope por IP: todo lo que no sea firma va antes; una firma solo cuenta si FALLA. */
export function rateLimitBefore(params: URLSearchParams): boolean {
  return !params.get("s");
}

export function rateLimitAfter(params: URLSearchParams, auth: FileAuth): boolean {
  return !!params.get("s") && !auth.ok;
}

const INLINE_SAFE = /^(application\/pdf|image\/(png|jpe?g|webp|gif|heic|heif|tiff))\b/;

/**
 * Respuesta del proxy: SIEMPRE 200 con los bytes en streaming (nunca un redirect
 * al Blob: lavori rechaza los 3xx). PDF e imágenes inline y sin CSP sandbox (el
 * visor de PDF de Chrome no abre con él); el resto, descarga con sandbox.
 */
export function fileResponse(blob: Response, safeName: string, wantDownload: boolean): Response {
  const contentType = (blob.headers.get("content-type") || "application/octet-stream").toLowerCase();
  const inlineSafe = INLINE_SAFE.test(contentType);
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Type": inlineSafe ? contentType : "application/octet-stream",
    "Content-Disposition": `${wantDownload || !inlineSafe ? "attachment" : "inline"}; filename="${safeName}"`,
    "X-Content-Type-Options": "nosniff",
  });
  if (!inlineSafe) headers.set("Content-Security-Policy", "sandbox");
  const len = blob.headers.get("content-length");
  if (len) headers.set("Content-Length", len);
  return new Response(blob.body, { status: 200, headers });
}
