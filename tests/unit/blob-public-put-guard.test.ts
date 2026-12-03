import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// Paso a Blob privado (RGPD): todo put NUEVO va por lib/blob-store.ts (putDoc).
// F2 (3-dic-2026): ya no queda ninguno fuera de putDoc; las subidas del navegador
// van por uploadDoc (lib/doc-upload-client.ts), que pide el modo al servidor.
const ALLOWED: Record<string, number> = {
  "lib/blob-store.ts": 1,
};

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const RE = /access:\s*["'`]public["'`]/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

test('ningún put nuevo con access "public" fuera de lib/blob-store.ts', () => {
  const found: Record<string, number> = {};
  for (const d of ["app", "lib", "components", "hooks", "src"]) {
    let files: string[] = [];
    try {
      files = walk(join(ROOT, d));
    } catch {
      continue;
    }
    for (const f of files) {
      const n = (readFileSync(f, "utf8").match(RE) || []).length;
      if (n) found[relative(ROOT, f)] = n;
    }
  }
  const extra = Object.entries(found).filter(([f, n]) => n > (ALLOWED[f] ?? 0));
  assert.deepEqual(extra, [], `access "public" nuevo (usa putDoc de lib/blob-store.ts): ${JSON.stringify(extra)}`);
});
