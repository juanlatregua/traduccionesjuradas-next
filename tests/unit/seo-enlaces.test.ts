import test from "node:test";
import assert from "node:assert/strict";
import {
  extractLinks, isPoorAnchor, bfsDepth, findOrphans, conflictingAnchors, suggestRedirect, parseSitemap, normalizeUrl, isOwnHost,
} from "../../lib/seo-enlaces-math.ts";

const B = "https://www.traduccionesjuradas.net/";

test("separa navegación de contenido y resuelve relativas", () => {
  const html = `<header><a href="/a">Inicio</a></header><main><p><a href="/b#x">Traductor jurado</a></p><nav><a href="/c">Índice</a></nav></main><footer><a href="/d">Legal</a></footer>`;
  const l = extractLinks(html, B);
  assert.deepEqual(l.map((x) => [x.href, x.zone]), [
    [B + "a", "nav"], [B + "b", "content"], [B + "c", "nav"], [B + "d", "nav"],
  ]);
});

test("imagen sin alt y con alt", () => {
  const l = extractLinks(`<main><a href="/x"><img src="a.png"></a><a href="/y"><img src="a.png" alt="Logo"></a></main>`, B);
  assert.equal(l[0].imageOnlyNoAlt, true);
  assert.equal(l[1].imageOnlyNoAlt, false);
  assert.equal(l[1].text, "Logo");
});

test("anclas pobres", () => {
  for (const t of ["aquí", "Click aquí", "Leer más »", "Read more", "", "  "]) assert.ok(isPoorAnchor(t), t);
  assert.ok(!isPoorAnchor("traductor jurado de francés"));
  assert.ok(isPoorAnchor("x", true));
});

test("profundidad BFS", () => {
  const g = new Map([["r", ["a"]], ["a", ["b"]], ["b", ["c", "r"]]]);
  const d = bfsDepth(g, "r");
  assert.equal(d.get("c"), 3);
  assert.equal(d.has("z"), false);
});

test("huérfanas: sin enlaces contextuales", () => {
  const inb = new Map([["u1", new Set(["r"])], ["u2", new Set(["u2"])]]);
  assert.deepEqual(findOrphans(["r", "u1", "u2", "u3"], inb, "r"), ["u2", "u3"]);
});

test("anclas idénticas a destinos distintos", () => {
  const c = conflictingAnchors([
    { text: "Ver precios", href: "/a" }, { text: "ver precios", href: "/b" }, { text: "otra", href: "/a" }, { text: "otra", href: "/a" },
  ]);
  assert.equal(c.length, 1);
  assert.equal(c[0].hrefs.length, 2);
});

test("propuesta 301 por similitud", () => {
  const s = suggestRedirect("/traductor-jurado-frances-marruecos", ["/precios", "/traductor-jurado/malaga", "/traductor-jurado-frances"]);
  assert.equal(s?.target, "/traductor-jurado-frances");
  assert.equal(suggestRedirect("/zzz", ["/precios"]), null);
});

test("sitemap, normalización y dominio propio", () => {
  assert.deepEqual(parseSitemap("<urlset><url><loc>https://a.es/x?a=1&amp;b=2</loc></url></urlset>"), ["https://a.es/x?a=1&b=2"]);
  assert.equal(normalizeUrl("/p/#h", B), B + "p");
  assert.equal(normalizeUrl("mailto:a@b.c", B), null);
  assert.ok(isOwnHost("blog.traduccionesjuradas.net"));
  assert.ok(!isOwnHost("holabonjour.es"));
});
