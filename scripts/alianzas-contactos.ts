// Regenera lib/alianzas-contactos.ts desde /Users/Shared/alianzas-tjnet (seguimiento, tandas, mensajes).
// Uso: npx tsx scripts/alianzas-contactos.ts — tras preparar o enviar cada tanda.
import { readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

const DIR = "/Users/Shared/alianzas-tjnet";
const WEBMAIL = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|orange|free|wanadoo|sfr|laposte|aol|gmx|proton|protonmail|telefonica|movistar)\./;
const emails = new Set<string>();
for (const f of readdirSync(DIR).filter((f) => /\.(md|csv)$/.test(f) && f !== "candidatos.csv" && f !== "directorios.csv")) {
  for (const m of readFileSync(join(DIR, f), "utf8").matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    const e = m[0].toLowerCase().replace(/\.+$/, "");
    if (!/traduccionesjuradas\.net|lavori\.es/.test(e)) emails.add(e);
  }
}
const lista = [...emails].sort();
const dominios = [...new Set(lista.map((e) => e.split("@")[1]).filter((d) => !WEBMAIL.test(d)))].sort();
writeFileSync(
  "lib/alianzas-contactos.ts",
  `// GENERADO por scripts/alianzas-contactos.ts — no editar a mano.\n// Contactos a los que hola@ escribió para presentarse (alianzas): sus respuestas no son pedidos.\nexport const ALIANZAS_EMAILS: readonly string[] = ${JSON.stringify(lista, null, 2)};\nexport const ALIANZAS_DOMINIOS: readonly string[] = ${JSON.stringify(dominios, null, 2)};\n`
);
console.log(`${lista.length} emails, ${dominios.length} dominios`);
