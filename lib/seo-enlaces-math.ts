export type Zone = "nav" | "content";
export interface Link {
  href: string;
  text: string;
  zone: Zone;
  imageOnlyNoAlt: boolean;
}

export const OWN_HOST = "traduccionesjuradas.net";

const POOR = [
  "aqui", "aquí", "click aqui", "click aquí", "clic aqui", "clic aquí", "haz clic aqui", "haz clic aquí",
  "mas informacion", "más información", "mas info", "más info", "leer mas", "leer más", "ver mas", "ver más",
  "saber mas", "saber más", "here", "click here", "read more", "more info", "learn more",
];

const norm = (s: string) =>
  s.toLowerCase().replace(/[\s ]+/g, " ").replace(/[.…>»→\-–:]+$/g, "").trim();

export function isPoorAnchor(text: string, imageOnlyNoAlt = false): boolean {
  if (imageOnlyNoAlt) return true;
  const t = norm(text);
  return t === "" || POOR.includes(t);
}

export function isOwnHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === OWN_HOST || h.endsWith("." + OWN_HOST);
}

export function normalizeUrl(raw: string, base?: string): string | null {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    let s = u.toString();
    if (u.pathname !== "/" && s.endsWith("/") && !u.search) s = s.slice(0, -1);
    return s;
  } catch {
    return null;
  }
}

export function parseSitemap(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    out.push(m[1].replace(/&amp;/g, "&"));
  }
  return out;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");

function spans(html: string, tag: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, "gi");
  for (const m of html.matchAll(re)) out.push([m.index!, m.index! + m[0].length]);
  return out;
}

const inAny = (pos: number, ss: Array<[number, number]>) => ss.some(([a, b]) => pos >= a && pos < b);

export function extractLinks(html: string, base: string): Link[] {
  const clean = html.replace(/<script\b[\s\S]*?<\/script>/gi, (m) => " ".repeat(m.length)).replace(/<style\b[\s\S]*?<\/style>/gi, (m) => " ".repeat(m.length));
  const mains = spans(clean, "main");
  const navs = [...spans(clean, "nav"), ...spans(clean, "header"), ...spans(clean, "footer"), ...spans(clean, "aside")];
  const out: Link[] = [];
  for (const m of clean.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const hm = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[1]);
    if (!hm) continue;
    const href = normalizeUrl(decode(hm[1] ?? hm[2]).trim(), base);
    if (!href) continue;
    const inner = m[2];
    const text = decode(inner.replace(/<img\b[^>]*>/gi, (im) => {
      const alt = /\balt\s*=\s*"([^"]*)"/i.exec(im);
      return alt ? ` ${alt[1]} ` : " ";
    }).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const hasImg = /<img\b/i.test(inner);
    const imageOnlyNoAlt = hasImg && text === "" && !/aria-label\s*=\s*"[^"]+"/i.test(m[1]);
    const aria = /aria-label\s*=\s*"([^"]+)"/i.exec(m[1]);
    const pos = m.index!;
    const inMain = mains.length ? inAny(pos, mains) : true;
    const zone: Zone = inMain && !inAny(pos, navs) ? "content" : "nav";
    out.push({ href, text: text || (aria ? decode(aria[1]) : ""), zone, imageOnlyNoAlt });
  }
  return out;
}

export function bfsDepth(graph: Map<string, string[]>, root: string): Map<string, number> {
  const depth = new Map<string, number>([[root, 0]]);
  const q = [root];
  for (let i = 0; i < q.length; i++) {
    const u = q[i];
    for (const v of graph.get(u) ?? []) {
      if (!depth.has(v)) {
        depth.set(v, depth.get(u)! + 1);
        q.push(v);
      }
    }
  }
  return depth;
}

export function findOrphans(sitemap: string[], contextualInbound: Map<string, Set<string>>, root: string): string[] {
  return sitemap.filter((u) => {
    if (u === root) return false;
    const src = contextualInbound.get(u);
    if (!src) return true;
    return [...src].every((s) => s === u);
  });
}

export function conflictingAnchors(links: Array<{ text: string; href: string }>): Array<{ text: string; hrefs: string[] }> {
  const by = new Map<string, Set<string>>();
  for (const l of links) {
    const t = norm(l.text);
    if (!t) continue;
    if (!by.has(t)) by.set(t, new Set());
    by.get(t)!.add(l.href);
  }
  return [...by].filter(([, s]) => s.size > 1).map(([text, s]) => ({ text, hrefs: [...s] })).sort((a, b) => b.hrefs.length - a.hrefs.length);
}

const tokens = (p: string) => new Set(p.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1));

export function suggestRedirect(path: string, candidates: string[]): { target: string; score: number } | null {
  const a = tokens(path);
  if (a.size === 0) return null;
  let best: { target: string; score: number } | null = null;
  for (const c of candidates) {
    const b = tokens(c);
    let inter = 0;
    for (const t of a) if (b.has(t)) inter++;
    const score = inter / (a.size + b.size - inter);
    if (score > (best?.score ?? 0)) best = { target: c, score };
  }
  return best && best.score >= 0.2 ? best : null;
}

export async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}
