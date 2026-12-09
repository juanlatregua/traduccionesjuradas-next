import test from "node:test";
import assert from "node:assert/strict";
import { canalDeToque, canalDeProcedencia, canalDePedido } from "../../lib/atribucion.ts";
import { sanearProcedencia } from "../../lib/entrada/procedencia.ts";

test("referrer → canal", () => {
  const c = (referrer: string) => canalDeToque({ referrer });
  assert.equal(c("google.com"), "google_organico");
  assert.equal(c("google.es"), "google_organico");
  assert.equal(c("google.co.uk"), "google_organico");
  assert.equal(c("com.google.android.googlequicksearchbox"), "google_organico");
  assert.equal(c("gemini.google.com"), "ia");
  assert.equal(c("chatgpt.com"), "ia");
  assert.equal(c("perplexity.ai"), "ia");
  assert.equal(c("bing.com"), "buscador_otro");
  assert.equal(c("duckduckgo.com"), "buscador_otro");
  assert.equal(c("l.facebook.com"), "social");
  assert.equal(c("lavori.es"), "lavori");
  assert.equal(c("app.lavori.es"), "lavori");
  assert.equal(c("outlook.live.com"), "campana_email");
  assert.equal(c("consulado.example.org"), "referido_web");
  assert.equal(c("direct"), "directo_web");
});

test("utm y clic mandan sobre el referrer", () => {
  assert.equal(canalDeToque({ referrer: "google.com", clic: "gclid" }), "google_ads");
  assert.equal(canalDeToque({ referrer: "direct", utm_source: "google", utm_medium: "cpc" }), "google_ads");
  assert.equal(canalDeToque({ referrer: "direct", utm_source: "chatgpt.com" }), "ia");
  assert.equal(canalDeToque({ referrer: "direct", utm_source: "boletin", utm_medium: "email" }), "campana_email");
  assert.equal(canalDeToque({ referrer: "direct", utm_source: "lavori" }), "lavori");
  assert.equal(canalDeToque({ referrer: "direct", utm_source: "socio" }), "referido_web");
});

test("primera visita gana a la sesión del pedido", () => {
  const p = sanearProcedencia({ referrer: "", landing: "/", primera: { referrer: "https://www.google.es/", landing: "/traductor-jurado-frances", dia: "2026-12-01", clic: "nope" } })!;
  assert.equal(p.primera?.referrer, "google.es");
  assert.equal(p.primera?.clic, undefined);
  assert.deepEqual(canalDeProcedencia(p), { canal: "google_organico", landing: "/traductor-jurado-frances" });
  assert.deepEqual(canalDeProcedencia(sanearProcedencia({ referrer: "", landing: "/" })), { canal: "directo_web", landing: "/" });
  assert.equal(canalDeProcedencia(null), null);
});

test("sanear: utm_term/content, clic conocido, día válido", () => {
  const p = sanearProcedencia({ referrer: "", utm_term: "traductor jurado", utm_content: "a@b.c", clic: "gclid", dia: "2026-12-09T10:00" })!;
  assert.equal(p.utm_term, "traductor jurado");
  assert.equal(p.utm_content, undefined);
  assert.equal(p.clic, "gclid");
  assert.equal(p.dia, "2026-12-09");
  assert.equal(sanearProcedencia({ referrer: "", dia: "ayer" })!.dia, undefined);
});

test("pedido: recurrente → web → inbound → web sin procedencia → desconocido", () => {
  const base = { recurrente: false, procedencia: null, inbound: [] as ("EMAIL" | "WHATSAPP")[], casoOrigen: null, orderSource: "quote" };
  const web = sanearProcedencia({ referrer: "google.com", landing: "/x" });
  assert.equal(canalDePedido({ ...base, recurrente: true, procedencia: web }).canal, "recurrente");
  assert.equal(canalDePedido({ ...base, procedencia: web, inbound: ["EMAIL"] }).canal, "google_organico");
  assert.equal(canalDePedido({ ...base, inbound: ["WHATSAPP", "EMAIL"] }).canal, "whatsapp");
  assert.equal(canalDePedido({ ...base, inbound: ["EMAIL"] }).canal, "email");
  assert.equal(canalDePedido({ ...base, casoOrigen: "puerta" }).canal, "web_sin_procedencia");
  assert.equal(canalDePedido({ ...base, orderSource: "funnel" }).canal, "web_sin_procedencia");
  assert.equal(canalDePedido({ ...base, casoOrigen: "email" }).canal, "email");
  assert.equal(canalDePedido({ ...base, casoOrigen: "backfill" }).canal, "desconocido");
});
