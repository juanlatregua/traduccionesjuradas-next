type Toque = { referrer: string; landing?: string; utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_term?: string; utm_content?: string; clic?: "gclid" | "msclkid" | "fbclid"; dia?: string };
export type Procedencia = Toque & { primera?: Toque };

const OWN_HOSTS = ["traduccionesjuradas.net"];
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
const CLICS = ["gclid", "msclkid", "fbclid"] as const;

const cut = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.trim().slice(0, max);
  return s || undefined;
};

function hostOf(v: unknown): string {
  const raw = cut(v, 300);
  if (!raw) return "direct";
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
  } catch {
    return "direct";
  }
  host = host.toLowerCase().replace(/^www\./, "").slice(0, 100);
  if (!host || OWN_HOSTS.some((o) => host === o || host.endsWith(`.${o}`))) return "direct";
  return host;
}

function sanearToque(r: Record<string, unknown>): Toque {
  const landing = cut(r.landing, 200);
  const out: Toque = { referrer: hostOf(r.referrer), ...(landing?.startsWith("/") ? { landing } : {}) };
  for (const k of UTM_KEYS) {
    const v = cut(r[k], 60);
    if (v && !v.includes("@")) out[k] = v;
  }
  if (CLICS.includes(r.clic as never)) out.clic = r.clic as Toque["clic"];
  const dia = cut(r.dia, 10);
  if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) out.dia = dia;
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function sanearProcedencia(raw: unknown): Procedencia | null {
  if (!isObj(raw)) return null;
  const out: Procedencia = sanearToque(raw);
  if (isObj(raw.primera)) out.primera = sanearToque(raw.primera);
  return out;
}
