import type { Procedencia } from "./entrada/procedencia.ts";

export type Canal =
  | "google_ads" | "google_organico" | "buscador_otro" | "ia" | "social" | "lavori" | "campana_email" | "referido_web" | "directo_web"
  | "web_sin_procedencia" | "email" | "whatsapp" | "recurrente" | "desconocido";

type Toque = Omit<Procedencia, "primera">;

const has = (host: string, list: string[]) => list.some((d) => host === d || host.endsWith(`.${d}`) || host.startsWith(`${d}.`));
const BUSCADORES = ["bing.com", "duckduckgo.com", "yahoo.com", "ecosia.org", "qwant.com", "yandex.ru", "yandex.com", "search.brave.com", "startpage.com"];
const IA = ["chatgpt.com", "chat.openai.com", "openai.com", "perplexity.ai", "gemini.google.com", "copilot.microsoft.com", "claude.ai", "you.com", "deepseek.com", "grok.com"];
const SOCIAL = ["facebook.com", "m.facebook.com", "l.facebook.com", "instagram.com", "l.instagram.com", "linkedin.com", "lnkd.in", "t.co", "x.com", "twitter.com", "tiktok.com", "youtube.com", "reddit.com", "wa.me", "whatsapp.com", "web.whatsapp.com"];
const LAVORI = ["lavori.es"];

/** Canal de una visita web a partir de utm, tipo de clic y host de procedencia. */
export function canalDeToque(t: Toque): Canal {
  const src = (t.utm_source ?? "").toLowerCase();
  const med = (t.utm_medium ?? "").toLowerCase();
  const ref = (t.referrer ?? "direct").toLowerCase();
  if (t.clic === "gclid" || (/google/.test(src) && /^(cpc|ppc|paid|ads?)$/.test(med))) return "google_ads";
  if (src) {
    if (has(src, IA) || /chatgpt|openai|perplexity|gemini|copilot|claude/.test(src)) return "ia";
    if (has(src, LAVORI) || src === "lavori") return "lavori";
    if (/^e-?mail|newsletter/.test(med) || /newsletter|mail/.test(src)) return "campana_email";
    if (/social/.test(med) || /facebook|instagram|linkedin|twitter|tiktok|whatsapp/.test(src)) return "social";
    if (src === "google" && /organic/.test(med)) return "google_organico";
  }
  if (ref === "direct") return src ? "referido_web" : "directo_web";
  if (/(^|\.)google\.[a-z.]+$/.test(ref) && !ref.startsWith("gemini.") || ref.startsWith("com.google.android")) return "google_organico";
  if (has(ref, IA)) return "ia";
  if (has(ref, BUSCADORES)) return "buscador_otro";
  if (has(ref, LAVORI)) return "lavori";
  if (has(ref, SOCIAL)) return "social";
  if (/mail\.|outlook\.|webmail/.test(ref)) return "campana_email";
  return "referido_web";
}

/** Primera visita si la hay (cookie de 90 días); si no, la de la sesión en que pidió. */
export function canalDeProcedencia(p: Procedencia | null | undefined): { canal: Canal; landing: string | null } | null {
  if (!p) return null;
  const t = p.primera ?? p;
  return { canal: canalDeToque(t), landing: t.landing ?? p.landing ?? null };
}

export type PedidoAtribuible = {
  recurrente: boolean;
  procedencia: Procedencia | null;
  inbound: ("EMAIL" | "WHATSAPP")[];
  casoOrigen: string | null;
  orderSource: string | null;
};

const ORIGEN_WEB = new Set(["puerta", "puerta_pago", "entrada:web"]);

/**
 * Canal de un pedido pagado. Orden: cliente que ya pagó antes → visita web medida → primer
 * contacto por email/WhatsApp → caso nacido en la web sin procedencia guardada → desconocido.
 */
export function canalDePedido(p: PedidoAtribuible): { canal: Canal; landing: string | null } {
  if (p.recurrente) return { canal: "recurrente", landing: null };
  const web = canalDeProcedencia(p.procedencia);
  if (web) return web;
  if (p.inbound[0] === "WHATSAPP") return { canal: "whatsapp", landing: null };
  if (p.inbound[0] === "EMAIL") return { canal: "email", landing: null };
  if (ORIGEN_WEB.has(p.casoOrigen ?? "") || p.orderSource === "funnel") return { canal: "web_sin_procedencia", landing: null };
  if (p.casoOrigen === "whatsapp") return { canal: "whatsapp", landing: null };
  if (p.casoOrigen === "email") return { canal: "email", landing: null };
  return { canal: "desconocido", landing: null };
}
