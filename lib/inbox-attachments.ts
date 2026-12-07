import { isZipDocument } from "./zip-entries.ts";

const EXPEDIENTE_ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/heic",
  "image/tiff",
  "image/webp",
  // Un zip se registra y se abre en el acto: cada PDF/imagen queda como documento propio (Elsa, 6-dic).
  "application/zip",
  "application/x-zip-compressed",
]);

/** ¿Entra este adjunto en el expediente? Graph a veces da los zip como application/octet-stream: el nombre .zip basta. */
export const expedienteAdmite = (contentType: string, name?: string | null) =>
  EXPEDIENTE_ALLOWED_TYPES.has(String(contentType || "").toLowerCase()) || isZipDocument({ fileName: name, mimeType: null });

const MIN_IMAGE_BYTES = 30 * 1024;

/** Firma/logo: imagen pequeña, inline o no. Una foto pegada en el cuerpo (iPhone la marca inline) cuenta como adjunto. */
export function isSignatureLike(a: { contentType: string; size: number; isInline: boolean }): boolean {
  if (a.contentType.startsWith("image/")) return a.size < MIN_IMAGE_BYTES;
  return a.isInline;
}

const MIN_SHORT_SIDE_PX = 400;

/** Decisión final para una imagen: firma si es pequeña, si es inline de lado corto <400 px, o si el remitente ya la mandó en otra conversación. */
export function isSignatureImage(a: {
  size: number;
  isInline: boolean;
  contentType: string;
  width?: number | null;
  height?: number | null;
  seenInOtherConversation?: boolean;
}): boolean {
  if (!a.contentType.startsWith("image/")) return a.isInline;
  if (a.size < MIN_IMAGE_BYTES) return true;
  if (!a.isInline) return false;
  if (a.seenInOtherConversation) return true;
  if (a.width && a.height && Math.min(a.width, a.height) < MIN_SHORT_SIDE_PX) return true;
  return false;
}

export const WA_RAFAGA_GAP_MS = 20 * 60_000;
export const WA_SETTLE_MS = 2 * 60_000;

/** WhatsApp entrega cada foto como un mensaje: la ráfaga de `selfId` son los mensajes encadenados con `gapMs` o menos entre uno y el siguiente, por orden de llegada. */
export function rafagaWhatsapp<T extends { id: string; receivedAt: Date }>(rows: readonly T[], selfId: string, gapMs = WA_RAFAGA_GAP_MS): T[] {
  const sorted = [...rows].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  const i = sorted.findIndex((r) => r.id === selfId);
  if (i < 0) return [];
  let from = i;
  let to = i;
  while (from > 0 && sorted[from].receivedAt.getTime() - sorted[from - 1].receivedAt.getTime() <= gapMs) from -= 1;
  while (to < sorted.length - 1 && sorted[to + 1].receivedAt.getTime() - sorted[to].receivedAt.getTime() <= gapMs) to += 1;
  return sorted.slice(from, to + 1);
}

/** El cliente aún está mandando fotos: el último mensaje de la ráfaga tiene menos de `settleMs`. */
export function rafagaAbierta(rows: readonly { receivedAt: Date }[], nowMs: number, settleMs = WA_SETTLE_MS): boolean {
  return rows.some((r) => nowMs - r.receivedAt.getTime() < settleMs);
}

/** WhatsApp sin texto ni adjunto guardado: su archivo se perdió al bajarlo de Twilio, y el lote queda corto. */
export function whatsappsVacios(rows: readonly { bodyText?: string | null; mediaJson?: unknown }[]): number {
  return rows.filter((r) => !String(r.bodyText || "").trim() && !(Array.isArray(r.mediaJson) && r.mediaJson.length > 0)).length;
}
