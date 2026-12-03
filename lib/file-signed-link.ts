// Enlace firmado (HMAC + caducidad) a un blob privado para máquinas ajenas (lavori
// descarga el sobre server-side). Firma el pathname del blob y la caducidad con
// ORDER_TOKEN_SECRET, separado por dominio de los tokens de pedido.
// Sin alias "@/": se prueba con node --test.

import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNED_LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function hmac(pathname: string, exp: number, secret: string): string {
  return createHmac("sha256", secret).update(`blob-file:v1:${pathname}:${exp}`).digest("hex");
}

export function signFilePath(
  pathname: string,
  secret: string,
  now = Date.now(),
  ttlMs = SIGNED_LINK_TTL_MS
): { e: string; s: string } {
  const exp = Math.floor((now + ttlMs) / 1000);
  return { e: String(exp), s: hmac(pathname, exp, secret) };
}

export function verifyFilePath(
  pathname: string,
  e: string,
  s: string,
  secret: string,
  now = Date.now()
): boolean {
  if (!secret || !/^\d{1,12}$/.test(e) || !/^[0-9a-f]{64}$/.test(s)) return false;
  const exp = Number(e);
  if (exp * 1000 < now) return false;
  const a = Buffer.from(hmac(pathname, exp, secret), "hex");
  const b = Buffer.from(s, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
