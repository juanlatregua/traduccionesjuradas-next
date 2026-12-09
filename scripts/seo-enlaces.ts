// Medición mensual de enlaces (solo lectura, contra producción). Uso: npx tsx scripts/seo-enlaces.ts [export.xlsx]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  bfsDepth, conflictingAnchors, extractLinks, findOrphans, isOwnHost, isPoorAnchor, normalizeUrl, parseSitemap, pool, suggestRedirect,
  type Link,
} from "../lib/seo-enlaces-math.ts";

const SITE = "https://www.traduccionesjuradas.net";
const ROOT = SITE + "/";
const UA = "tjnet-seo-enlaces";
const CONC = 6;
const MAX_PAGES = 3000;
const XLSX = process.argv[2] || "/Users/nip/Downloads/traduccionesjuradas.net-Latest links-2026-12-09.xlsx";
const DATE = new Date().toISOString().slice(0, 10);
const ASSET = /\.(png|jpe?g|gif|webp|avif|svg|ico|css|js|json|xml|txt|pdf|docx?|xlsx?|zip|mp4|woff2?|ttf)(\?|$)/i;

interface Probe { status: number; chain: Array<{ url: string; status: number }>; finalUrl: string; finalStatus: number; html?: string }
const cache = new Map<string, Promise<Probe>>();

async function probeOnce(url: string): Promise<Probe> {
  const chain: Probe["chain"] = [];
  let cur = url;
  let first = 0;
  for (let hop = 0; hop < 8; hop++) {
    let r: Response;
    try {
      r = await fetch(cur, { redirect: "manual", headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
    } catch {
      return { status: first || 0, chain, finalUrl: cur, finalStatus: 0 };
    }
    if (!first) first = r.status;
    if (r.status >= 300 && r.status < 400) {
      chain.push({ url: cur, status: r.status });
      const loc = r.headers.get("location");
      const next = loc ? normalizeUrl(loc, cur) : null;
      if (!next) return { status: first, chain, finalUrl: cur, finalStatus: r.status };
      cur = next;
      continue;
    }
    const ct = r.headers.get("content-type") ?? "";
    const html = r.status === 200 && ct.includes("text/html") ? await r.text() : undefined;
    if (!html) await r.body?.cancel().catch(() => {});
    return { status: first, chain, finalUrl: cur, finalStatus: r.status, html };
  }
  return { status: first, chain, finalUrl: cur, finalStatus: 310 };
}
const probe = (u: string) => {
  if (!cache.has(u)) cache.set(u, probeOnce(u));
  return cache.get(u)!;
};

const crawlable = (u: string) => {
  const x = new URL(u);
  return isOwnHost(x.hostname) && !ASSET.test(x.pathname) && !x.pathname.startsWith("/_next/") && !x.pathname.startsWith("/api/") && !x.search;
};

async function main() {
  const sm = await (await fetch(SITE + "/sitemap.xml", { headers: { "user-agent": UA } })).text();
  let sitemap = parseSitemap(sm).map((u) => normalizeUrl(u)!).filter(Boolean);
  if (sitemap.length && sm.includes("<sitemapindex")) {
    const subs = sitemap;
    sitemap = [];
    for (const s of subs) sitemap.push(...parseSitemap(await (await fetch(s, { headers: { "user-agent": UA } })).text()).map((u) => normalizeUrl(u)!));
  }
  sitemap = [...new Set(sitemap)];

  // 1. Rastreo
  const links = new Map<string, Link[]>();
  const seen = new Set<string>([ROOT, ...sitemap]);
  let queue = [...seen];
  const targets = new Set<string>();
  while (queue.length && seen.size <= MAX_PAGES + 200) {
    const batch = queue;
    queue = [];
    await pool(batch, CONC, async (u) => {
      const p = await probe(u);
      if (p.html) {
        const ls = extractLinks(p.html, p.finalUrl);
        links.set(u, ls);
        for (const l of ls) {
          if (!isOwnHost(new URL(l.href).hostname)) continue;
          targets.add(l.href);
          if (crawlable(l.href) && !seen.has(l.href) && seen.size < MAX_PAGES) { seen.add(l.href); queue.push(l.href); }
        }
      }
      if (p.chain.length && crawlable(p.finalUrl) && !seen.has(p.finalUrl) && seen.size < MAX_PAGES) { seen.add(p.finalUrl); queue.push(p.finalUrl); }
    });
  }
  const pagesCrawled = links.size;

  // 2. Rotos / redirecciones
  await pool([...targets].filter((t) => !cache.has(t)), CONC, probe);
  const broken: Array<{ from: string; to: string; status: number; kind: string }> = [];
  const redirects: typeof broken = [];
  for (const [from, ls] of links) {
    for (const l of ls) {
      if (!targets.has(l.href)) continue;
      const p = await probe(l.href);
      if (p.chain.length) {
        const final = p.finalStatus;
        redirects.push({ from, to: l.href, status: p.status, kind: `${p.chain.length > 1 ? "cadena " + p.chain.length + " saltos" : "redirección"} -> ${p.finalUrl} (${final})` });
      } else if (p.finalStatus >= 400 || p.finalStatus === 0) broken.push({ from, to: l.href, status: p.finalStatus, kind: "roto" });
    }
  }
  const uniq = <T extends { from: string; to: string }>(a: T[]) => [...new Map(a.map((x) => [x.from + "|" + x.to, x])).values()];
  const brokenU = uniq(broken), redirU = uniq(redirects);

  // 3. Huérfanas
  const ctxIn = new Map<string, Set<string>>();
  const graph = new Map<string, string[]>();
  for (const [from, ls] of links) {
    graph.set(from, [...new Set(ls.map((l) => l.href))]);
    for (const l of ls) {
      if (l.zone !== "content") continue;
      if (!ctxIn.has(l.href)) ctxIn.set(l.href, new Set());
      ctxIn.get(l.href)!.add(from);
    }
  }
  for (const [from] of links) {
    const p = await probe(from);
    if (p.chain.length) graph.set(from, [...(graph.get(from) ?? []), p.finalUrl]);
  }
  const orphans = findOrphans(sitemap, ctxIn, ROOT);
  const navOnly = orphans.filter((u) => [...(links.entries())].some(([from, ls]) => from !== u && ls.some((l) => l.href === u)));

  // 4. Profundidad
  for (const u of sitemap) { const p = await probe(u); if (p.chain.length) graph.set(u, [...(graph.get(u) ?? []), p.finalUrl]); }
  const depth = bfsDepth(graph, ROOT);
  const deep = sitemap.filter((u) => (depth.get(u) ?? 99) > 3).map((u) => ({ u, d: depth.get(u) ?? 99 })).sort((a, b) => b.d - a.d);
  const maxDepth = Math.max(...sitemap.map((u) => depth.get(u) ?? 0).filter((d) => d < 99), 0);

  // 5. Anclas
  const poor: Array<{ from: string; to: string; text: string }> = [];
  const allContent: Array<{ text: string; href: string }> = [];
  for (const [from, ls] of links) for (const l of ls) {
    if (!isOwnHost(new URL(l.href).hostname)) continue;
    if (isPoorAnchor(l.text, l.imageOnlyNoAlt)) poor.push({ from, to: l.href, text: l.imageOnlyNoAlt ? "[imagen sin alt]" : l.text || "[vacía]" });
    if (l.zone === "content") allContent.push({ text: l.text, href: l.href });
  }
  const poorU = uniq(poor);
  const conflicts = conflictingAnchors(allContent).filter((c) => !isPoorAnchor(c.text));

  // 6. Externos
  const srcs = execFileSync("python3", ["-I", "-W", "ignore", "-c",
    "import sys,openpyxl\nwb=openpyxl.load_workbook(sys.argv[1])\nfor r in list(wb.active.iter_rows(values_only=True))[1:]:\n  print(r[0])", XLSX], { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean);
  const ext: Array<{ src: string; target: string; ok: boolean }> = [];
  const srcStats = { ok: 0, fail: 0, noLink: 0 };
  await pool(srcs, CONC, async (src) => {
    try {
      const r = await fetch(src, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { srcStats.fail++; return; }
      const html = await r.text();
      const mine = [...new Set(extractLinks(html, src).map((l) => l.href).filter((h) => isOwnHost(new URL(h).hostname)))];
      if (!mine.length) srcStats.noLink++; else srcStats.ok++;
      for (const t of mine) ext.push({ src, target: t, ok: true });
    } catch { srcStats.fail++; }
  });
  const extTargets = [...new Set(ext.map((e) => e.target))];
  await pool(extTargets, CONC, probe);
  const lost: Array<{ target: string; n: number; srcs: string[]; sug: string }> = [];
  const sitePaths = sitemap.map((u) => new URL(u).pathname);
  for (const t of extTargets) {
    const p = await probe(t);
    if (p.finalStatus === 404 || p.finalStatus === 410) {
      const s = ext.filter((e) => e.target === t).map((e) => e.src);
      const sg = suggestRedirect(new URL(t).pathname, sitePaths);
      lost.push({ target: t, n: s.length, srcs: s, sug: sg ? `${sg.target} (sim ${sg.score.toFixed(2)})` : "portada / sin equivalente claro" });
    }
  }
  lost.sort((a, b) => b.n - a.n);

  // Informe
  const short = (u: string) => u.replace(SITE, "") || "/";
  const L: string[] = [];
  L.push(`# Enlaces rotos y enlazado interno — MEDIDO ${DATE}`);
  L.push(`Fuente: producción ${SITE}, UA «${UA}», concurrencia ${CONC}. Solo medición, nada aplicado.`);
  L.push(`- Sitemap: ${sitemap.length} URLs (MEDIDO ${DATE}); páginas HTML rastreadas: ${pagesCrawled}; destinos internos distintos: ${targets.size}.`);
  L.push(`## 2. Internos rotos y redirecciones`);
  L.push(`- Enlaces rotos (4xx/5xx/sin respuesta): ${brokenU.length} (MEDIDO ${DATE}). Enlaces a redirecciones: ${redirU.length}, cadenas >1 salto: ${redirU.filter((r) => r.kind.startsWith("cadena")).length}.`);
  for (const b of brokenU.slice(0, 12)) L.push(`  - ${short(b.from)} -> ${short(b.to)} [${b.status}]`);
  const byTo = new Map<string, { n: number; ex: string; r: (typeof redirU)[0] }>();
  for (const r of redirU) { const e = byTo.get(r.to); byTo.set(r.to, { n: (e?.n ?? 0) + 1, ex: e?.ex ?? r.from, r }); }
  for (const [to, e] of [...byTo].sort((a, b) => b[1].n - a[1].n).slice(0, 12)) L.push(`  - -> ${short(to)} [${e.r.status}] desde ${e.n} páginas (p. ej. ${short(e.ex)}) ${e.r.kind.replace(SITE, "")}`);
  L.push(`## 3. Huérfanas (sitemap sin enlace contextual)`);
  L.push(`- ${orphans.length} de ${sitemap.length} (MEDIDO ${DATE}); solo con navegación: ${navOnly.length}; sin ningún enlace: ${orphans.length - navOnly.length}.`);
  for (const o of orphans.slice(0, 15)) L.push(`  - ${short(o)}`);
  L.push(`## 4. Profundidad de clic desde la portada`);
  const cg = new Map<string, string[]>();
  for (const [from, ls] of links) cg.set(from, [...new Set(ls.filter((l) => l.zone === "content").map((l) => l.href))]);
  const cd = bfsDepth(cg, ROOT);
  const cDeep = sitemap.filter((u) => (cd.get(u) ?? 99) > 3);
  L.push(`- Con toda la red de enlaces: máxima ${maxDepth}; > 3 clics: ${deep.length}. Solo con enlaces contextuales (sin menú/pie): > 3 clics o inalcanzables: ${cDeep.length} (MEDIDO ${DATE}).`);
  for (const u of cDeep.slice(0, 6)) L.push(`  - contextual: ${short(u)}: ${cd.get(u) ?? "inalcanzable"}`);
  for (const d of deep.slice(0, 10)) L.push(`  - ${short(d.u)}: ${d.d === 99 ? "inalcanzable" : d.d}`);
  L.push(`## 5. Anclas`);
  L.push(`- Pobres (aquí/leer más/vacías/imagen sin alt): ${poorU.length} enlaces internos (MEDIDO ${DATE}). Anclas idénticas a destinos distintos: ${conflicts.length}.`);
  for (const p of poorU.slice(0, 8)) L.push(`  - «${p.text}» ${short(p.from)} -> ${short(p.to)}`);
  for (const c of conflicts.slice(0, 6)) L.push(`  - «${c.text}» -> ${c.hrefs.length} destinos (${c.hrefs.slice(0, 2).map(short).join(", ")}…)`);
  L.push(`## 6. Enlaces externos a URLs nuestras`);
  L.push(`- Fuentes del export: ${srcs.length}; abiertas con enlace nuestro: ${srcStats.ok}; abiertas sin enlace visible: ${srcStats.noLink}; no abren: ${srcStats.fail}. URLs nuestras enlazadas: ${extTargets.length} (MEDIDO ${DATE}).`);
  for (const t of extTargets) { const p = await probe(t); L.push(`  - ${t} -> ${p.finalStatus}${p.chain.length ? " vía " + p.chain.length + " redirección/es" : ""}, ${ext.filter((e) => e.target === t).length} fuentes`); }
  L.push(`- Acaban en 404/410 (autoridad perdida): ${lost.length}.`);
  for (const x of lost.slice(0, 15)) L.push(`  - ${x.target} (${x.n} fuente/s, p. ej. ${x.srcs[0]}) -> proponer 301 a ${x.sug}`);
  mkdirSync("qa/seo", { recursive: true });
  const out = L.slice(0, 80);
  writeFileSync(`qa/seo/enlaces-${DATE}.md`, out.join("\n") + "\n");
  console.log(out.join("\n"));
}
main().catch((e) => { console.error(e); process.exit(1); });
