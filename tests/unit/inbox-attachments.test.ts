import test from "node:test";
import assert from "node:assert/strict";
import { expedienteAdmite, isSignatureLike } from "../../lib/inbox-attachments.ts";

test("justificante de Aline: foto inline de 212 KB (iPhone) cuenta como adjunto", () => {
  assert.equal(isSignatureLike({ contentType: "image/jpeg", size: 212362, isInline: true }), false);
});

test("logo de firma inline o no, por debajo de 30 KB: fuera", () => {
  assert.equal(isSignatureLike({ contentType: "image/png", size: 8000, isInline: true }), true);
  assert.equal(isSignatureLike({ contentType: "image/png", size: 8000, isInline: false }), true);
});

test("PDF adjunto cuenta; adjunto inline que no es imagen no", () => {
  assert.equal(isSignatureLike({ contentType: "application/pdf", size: 5000, isInline: false }), false);
  assert.equal(isSignatureLike({ contentType: "application/octet-stream", size: 5000, isInline: true }), true);
});

import { isSignatureImage } from "../../lib/inbox-attachments.ts";

const img = (o: Partial<Parameters<typeof isSignatureImage>[0]>) =>
  isSignatureImage({ contentType: "image/jpeg", isInline: true, size: 100000, width: 1000, height: 1000, ...o });

test("isSignatureImage: casos reales", () => {
  assert.equal(img({ size: 212362, width: 1206, height: 1808 }), false); // Aline
  assert.equal(img({ size: 212362, width: 1206, height: 1808, seenInOtherConversation: false }), false);
  assert.equal(img({ size: 79000, width: 1334, height: 1334 }), false); // Olmalca, primera vez
  assert.equal(img({ size: 79000, width: 1334, height: 1334, seenInOtherConversation: true }), true); // Olmalca repetida
  assert.equal(img({ size: 41000, width: 500, height: 336 }), true); // Calamus
  assert.equal(img({ size: 32000, contentType: "image/png", width: 150, height: 112 }), true); // DXC
  assert.equal(img({ size: 5000000, width: 4032, height: 3024 }), false); // foto móvil
  assert.equal(img({ size: 200000, width: 1600, height: 511 }), false); // captura
});

test("isSignatureImage: sin dimensiones no descarta; adjunto no inline nunca por dimensiones; no-imagen inline fuera", () => {
  assert.equal(img({ width: null, height: null }), false);
  assert.equal(img({ isInline: false, width: 100, height: 100 }), false);
  assert.equal(img({ size: 1000, isInline: false }), true);
  assert.equal(img({ contentType: "application/pdf", isInline: true }), true);
});

test("expediente de la bandeja: el zip entra (también como octet-stream); un .exe no", () => {
  assert.equal(expedienteAdmite("application/x-zip-compressed", "Traducción.zip"), true);
  assert.equal(expedienteAdmite("application/octet-stream", "docs.ZIP"), true);
  assert.equal(expedienteAdmite("application/pdf", "a.pdf"), true);
  assert.equal(expedienteAdmite("application/octet-stream", "setup.exe"), false);
});

test("ráfaga de WhatsApp: fotos encadenadas van juntas; un mensaje de horas antes, no", async () => {
  const { rafagaWhatsapp, rafagaAbierta } = await import("../../lib/inbox-attachments.ts");
  const at = (min: number) => new Date(Date.UTC(2026, 11, 7, 10, min));
  const rows = [{ id: "viejo", receivedAt: at(-300) }, { id: "c", receivedAt: at(21) }, { id: "a", receivedAt: at(0) }, { id: "b", receivedAt: at(1) }, { id: "tarde", receivedAt: at(90) }];
  assert.deepEqual(rafagaWhatsapp(rows, "b").map((r) => r.id), ["a", "b", "c"]);
  assert.deepEqual(rafagaWhatsapp(rows, "tarde").map((r) => r.id), ["tarde"]);
  assert.deepEqual(rafagaWhatsapp(rows, "no-esta"), []);
  assert.equal(rafagaAbierta(rows.slice(1, 4), at(22).getTime()), true);
  assert.equal(rafagaAbierta(rows.slice(1, 4), at(24).getTime()), false);
});

test("ráfaga de WhatsApp: el corte es a más de 20 min exactos y la espera de 2 min cuenta desde el ÚLTIMO mensaje", async () => {
  const { rafagaWhatsapp, rafagaAbierta, WA_RAFAGA_GAP_MS, WA_SETTLE_MS } = await import("../../lib/inbox-attachments.ts");
  const t0 = Date.UTC(2026, 11, 7, 10, 0);
  const rows = [{ id: "a", receivedAt: new Date(t0) }, { id: "b", receivedAt: new Date(t0 + WA_RAFAGA_GAP_MS) }, { id: "c", receivedAt: new Date(t0 + 2 * WA_RAFAGA_GAP_MS + 1) }];
  assert.deepEqual(rafagaWhatsapp(rows, "a").map((r) => r.id), ["a", "b"]);
  assert.deepEqual(rafagaWhatsapp(rows, "c").map((r) => r.id), ["c"]);
  // Una cadena larga (cada foto a 19 min de la anterior) sigue siendo una sola petición, se mire desde donde se mire.
  const cadena = [0, 19, 38, 57].map((m, i) => ({ id: `f${i}`, receivedAt: new Date(t0 + m * 60_000) }));
  for (const r of cadena) assert.deepEqual(rafagaWhatsapp(cadena, r.id).map((x) => x.id), ["f0", "f1", "f2", "f3"]);
  // La primera foto es vieja pero la última acaba de llegar: sigue abierta; se cierra justo a los 2 min de la última.
  const ultima = cadena[3].receivedAt.getTime();
  assert.equal(rafagaAbierta(cadena, ultima + WA_SETTLE_MS - 1), true);
  assert.equal(rafagaAbierta(cadena, ultima + WA_SETTLE_MS), false);
  assert.equal(rafagaAbierta([], ultima), false);
});

test("WhatsApp sin texto ni archivo guardado (descarga de Twilio fallida): se cuenta para no presupuestar un lote corto", async () => {
  const { whatsappsVacios } = await import("../../lib/inbox-attachments.ts");
  const foto = { bodyText: null, mediaJson: [{ url: "https://x/a.jpg" }] };
  assert.equal(whatsappsVacios([foto, { bodyText: "hola", mediaJson: null }]), 0);
  assert.equal(whatsappsVacios([foto, { bodyText: null, mediaJson: null }, { bodyText: "  ", mediaJson: [] }, { bodyText: null }]), 3);
});
