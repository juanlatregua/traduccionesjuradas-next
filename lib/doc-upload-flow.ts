// Qué flujo de subida del navegador vale según el modo del servidor. Puro: lo
// prueba node --test. Un navegador con el modo viejo en caché no puede subir en
// público con el interruptor encendido (ni al revés): se le pide recargar.

const RELOAD = "La subida ha cambiado de modo. Recarga la página y vuelve a intentarlo.";

export function uploadFlowError(type: unknown, mode: "public" | "private"): string | null {
  if (type === "blob.generate-presigned-url") return mode === "private" ? null : RELOAD;
  if (type === "blob.generate-client-token") return mode === "public" ? null : RELOAD;
  return null;
}
