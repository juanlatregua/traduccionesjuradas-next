// Proxy autorizado de los blobs PRIVADOS (paso a privado, RGPD). La ruta es el
// pathname del blob en la tienda privada; la credencial va en el query
// (?ref&t cliente · ?a colaborador · ?q presupuesto · ?en puerta · ?e&s firmado · sin nada, staff) y solo
// abre lo que la BD ata a ese pedido o presupuesto. Ver lib/file-proxy-auth.ts.

import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { blobHostFromToken, privateBlobCred } from "@/lib/blob-hosts";
import { FILE_PROXY_PREFIX, readBlob } from "@/lib/blob-store";
import { authorizeFile, blobUrlFromProxyPath, fileResponse, rateLimitAfter, rateLimitBefore } from "@/lib/file-proxy-auth";
import { fileProxyDeps } from "@/lib/file-proxy-db";
import { safeDocName } from "@/lib/pdf-extract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function deny(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

export async function GET(req: Request) {
  const reqUrl = new URL(req.url);
  const limited = async () =>
    !(await checkRateLimit({ key: `files:${getClientIp(req)}`, limit: 120, windowMs: 10 * 60 * 1000 })).ok;
  // Una firma válida (lavori baja el sobre entero desde una IP) no gasta tope; una que falla, sí.
  if (rateLimitBefore(reqUrl.searchParams) && (await limited())) return deny(429, "Demasiadas peticiones. Espera unos minutos.");

  const privateHost = blobHostFromToken(privateBlobCred(), "private");
  const blobUrl = blobUrlFromProxyPath(reqUrl.pathname.slice(FILE_PROXY_PREFIX.length), privateHost);
  if (!blobUrl) return deny(404, "Documento no disponible.");

  const auth = await authorizeFile(blobUrl, reqUrl.searchParams, fileProxyDeps(req));
  if (rateLimitAfter(reqUrl.searchParams, auth) && (await limited())) return deny(429, "Demasiadas peticiones. Espera unos minutos.");
  if (!auth.ok) return deny(auth.status, auth.status === 401 ? "Inicia sesión." : "Acceso denegado.");

  const res = await readBlob(blobUrl);
  if (!res.ok || !res.body) return deny(404, "Documento no disponible.");

  const segments = reqUrl.pathname.split("/");
  let fileName = "documento";
  try {
    fileName = decodeURIComponent(segments[segments.length - 1] || "documento");
  } catch {}
  return fileResponse(res, safeDocName(fileName), reqUrl.searchParams.get("download") === "1");
}
