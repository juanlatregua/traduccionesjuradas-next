/*
  Barrido de CASADO entre canales (WhatsApp/email ↔ puerta web) — SOLO LECTURA: lista lo que se casaría y lo dudoso.
  Uso:  npx tsx --env-file=.env.local scripts/casar-barrido.ts [--dias=14]
  El casado real lo hace el cron de lead-sla (lib/caso/casar-db.ts, ventana de 48 h).
*/
import { casarRecientes } from "@/lib/caso/casar-db";
import { prisma } from "@/lib/prisma";

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
  const dias = Number(args.dias || 14);
  const r = await casarRecientes({ horas: dias * 24, dryRun: true });
  const casar = r.filter((x) => x.accion === "casar");
  const dudosos = r.filter((x) => x.accion === "dudoso");
  console.log(`CASADO — últimos ${dias} días (sin escribir)\n\nSE CASARÍAN (${casar.length}):`);
  for (const x of casar) console.log(`  ${x.de}  →  ${x.con[0]}   [${x.senales?.join("+")}]`);
  console.log(`\nDUDOSOS, no se casan (${dudosos.length}):`);
  for (const x of dudosos) console.log(`  ${x.de}  ¿=  ${x.con.join(" | ")}   (${x.motivo})`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
