// Publica o programa en la página de Facebook (Graph API, token de usuario del sistema).
//   npx tsx --env-file=.env.local scripts/facebook-publicar.ts comprobar
//   npx tsx --env-file=.env.local scripts/facebook-publicar.ts publicar <imagen.png> <texto.txt> [AAAA-MM-DDTHH:MM]
// Con fecha (hora de Madrid) se programa; sin fecha sale ya. Env: META_PAGE_ID, META_PAGE_TOKEN.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const V = process.env.META_GRAPH_VERSION || "v22.0";
const PAGE = process.env.META_PAGE_ID;
const TOKEN = process.env.META_PAGE_TOKEN;
const G = `https://graph.facebook.com/${V}`;

function madridToUnix(local: string): number {
  const guess = new Date(`${local}:00Z`);
  const off = new Date(guess.toLocaleString("en-US", { timeZone: "Europe/Madrid" })).getTime() -
    new Date(guess.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return Math.floor((guess.getTime() - off) / 1000);
}

async function pageToken(): Promise<string> {
  const r = await fetch(`${G}/${PAGE}?fields=access_token&access_token=${TOKEN}`);
  const j: any = await r.json();
  if (!j.access_token) throw new Error("Sin token de página: " + JSON.stringify(j));
  return j.access_token;
}

async function main() {
  if (!PAGE || !TOKEN) throw new Error("Faltan META_PAGE_ID / META_PAGE_TOKEN en .env.local");
  const PT = await pageToken();
  const [cmd, img, txt, when] = process.argv.slice(2);

  if (cmd === "comprobar") {
    const r = await fetch(`${G}/${PAGE}?fields=name,link,followers_count&access_token=${PT}`);
    console.log(r.status, await r.json());
    const s = await fetch(`${G}/${PAGE}/scheduled_posts?fields=message,scheduled_publish_time&access_token=${PT}`);
    console.log("programadas:", JSON.stringify(await s.json()).slice(0, 800));
    return;
  }
  if (cmd !== "publicar" || !img || !txt) throw new Error("uso: publicar <imagen> <texto.txt> [AAAA-MM-DDTHH:MM]");

  const form = new FormData();
  form.append("source", new Blob([readFileSync(img)], { type: "image/png" }), basename(img));
  form.append("caption", readFileSync(txt, "utf8").trim());
  form.append("access_token", PT);
  if (when) {
    const ts = madridToUnix(when);
    if (ts - Date.now() / 1000 < 600) throw new Error("La fecha programada debe ser al menos 10 min en el futuro");
    form.append("published", "false");
    form.append("scheduled_publish_time", String(ts));
  }
  const r = await fetch(`${G}/${PAGE}/photos`, { method: "POST", body: form });
  console.log(r.status, JSON.stringify(await r.json()), when ? `programada ${when} (Madrid)` : "publicada");
}

main().catch((e) => { console.error(String(e)); process.exit(1); });
