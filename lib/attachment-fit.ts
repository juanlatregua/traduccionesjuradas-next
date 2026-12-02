// lib/attachment-fit.ts — Reparto de adjuntos por tamaño total del email (puro, sin dependencias).

// Tope del email entero (en base64, que es lo que pesa al enviarse). Exchange
// rechaza por encima de 35 MB (Auream 26_9565B3: 13 adjuntos = 36 MB, rebotado).
export const MAX_EMAIL_ATTACH_B64 = 24 * 1024 * 1024;

// Qué adjuntos caben en un email, en orden, contando antes los fijos (la factura).
// Los que no caben se devuelven como null: quien llama los manda como enlace.
export function fitAttachmentsInEmail<T extends { contentBytes: string } | null>(
  items: T[],
  fixed: { contentBytes: string }[] = [],
  budget = MAX_EMAIL_ATTACH_B64
): (T | null)[] {
  let used = fixed.reduce((s, a) => s + a.contentBytes.length, 0);
  return items.map((a) => {
    if (!a) return null;
    if (used + a.contentBytes.length > budget) return null;
    used += a.contentBytes.length;
    return a;
  });
}

// Texto para el cuerpo del email con los documentos que no van adjuntos (pesados o
// que no se pudieron leer): sin esto desaparecían en silencio.
export function linksForMissing(files: { url: string; filename?: string | null }[], fitted: unknown[]): string {
  const missing = files.map((f, i) => ({ f, i })).filter(({ i }) => !fitted[i]);
  if (!missing.length) return "";
  return `\n\nDocumentos para descargar:\n${missing.map(({ f, i }) => `${f.filename || `Documento ${i + 1}`}\n${f.url}`).join("\n")}`;
}
