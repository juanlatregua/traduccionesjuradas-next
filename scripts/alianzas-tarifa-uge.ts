// Seguimiento de alianzas (Juan, 10-dic-2026): tarifa UGE-teletrabajo a los 8 despachos, el día que toca su seguimiento.
// Envía a quien ya le toque y no haya recibido; si el despacho contestó, no se le escribe (lo lleva Juan).
// Uso: npx tsx --env-file=.env.local scripts/alianzas-tarifa-uge.ts [enviar]   (sin «enviar» solo enseña qué haría)
import { existsSync, readFileSync, appendFileSync } from "fs";
import { sendMail } from "@/lib/azure-mail";
import { hasInboxMessageFrom } from "@/lib/azure-mail-read";

const PDF = "/Users/Shared/uge-precios/Tarifa_traduccion_jurada_UGE_teletrabajo.pdf";
const LOG = "/Users/Shared/alianzas-tjnet/tarifa-uge-enviados.log";
const HASTA = "2026-12-31";

const DESPACHOS = [
  { nombre: "Legalteam", email: "info@legalteam.es", contacto: "2026-12-07", dia: "2026-12-14" },
  { nombre: "Llobet & Beirat Abogados", email: "llobetbeirat@llobetbeirat.com", contacto: "2026-12-09", dia: "2026-12-16" },
  { nombre: "Lawants", email: "madrid@lawants.com", contacto: "2026-12-09", dia: "2026-12-16" },
  { nombre: "M&B Avocats", email: "info@mbavocats.eu", contacto: "2026-12-09", dia: "2026-12-16" },
  { nombre: "Lexwell", email: "contact@lexwell-legal.com", contacto: "2026-12-09", dia: "2026-12-16" },
  { nombre: "ARA Abogados", email: "info@araabogados.es", contacto: "2026-12-09", dia: "2026-12-16" },
  { nombre: "Linkia Legal", email: "contacto@linkialegal.es", contacto: "2026-12-09", dia: "2026-12-16" },
  { nombre: "Expat Abogados", email: "legal@expatabogados.com", contacto: "2026-12-09", dia: "2026-12-16" },
];

const ASUNTO = "Tarifa de traducción jurada para expedientes de teletrabajo (UGE)";
const TEXTO = `Buenos días:

Les escribí hace unos días para presentarles nuestro servicio. Les adjunto la tarifa por documento que aplicamos a los expedientes de teletrabajo internacional ante la UGE con documentos en francés (Marruecos, Argelia, Túnez, Francia…): precio cerrado antes de empezar, entrega en 1 día hábil y PDF con firma electrónica listo para la sede electrónica.

La tarifa también está en línea: https://www.traduccionesjuradas.net/uge-ce/es/precios

Si tienen un expediente en curso, basta con reenviarnos los documentos y les respondemos el mismo día con el presupuesto.

Un saludo,
El equipo de TraduccionesJuradas.net
Juan Silva Moreno, traductor-intérprete jurado de francés n.º 3850 (MAEC)`;

(async () => {
  const enviar = process.argv[2] === "enviar";
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  if (hoy > HASTA) return console.log("Fuera de plazo: no se envía nada.");
  const hechos = existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
  const html = TEXTO.split("\n\n").map((p) => `<p>${p.replace(/\n/g, "<br>").replace(/(https:\/\/\S+)/, '<a href="$1">$1</a>')}</p>`).join("");
  const adjunto = { name: "Tarifa traduccion jurada UGE teletrabajo.pdf", contentType: "application/pdf", contentBytes: readFileSync(PDF).toString("base64") };
  for (const d of DESPACHOS) {
    if (d.dia > hoy || hechos.includes(`\t${d.email}\t`)) continue;
    if (await hasInboxMessageFrom(d.email, new Date(d.contacto))) {
      console.log(`${d.nombre}: contestó, no se le escribe (lo lleva Juan).`);
      if (enviar) appendFileSync(LOG, `${new Date().toISOString()}\t${d.email}\tCONTESTÓ, sin envío\n`);
      continue;
    }
    if (!enviar) { console.log(`${d.nombre} <${d.email}>: se enviaría.`); continue; }
    await sendMail({ to: d.email, subject: ASUNTO, text: TEXTO, html, attachments: [adjunto], saveToSentItems: true });
    appendFileSync(LOG, `${new Date().toISOString()}\t${d.email}\tenviado\n`);
    console.log(`${d.nombre}: enviado.`);
  }
  process.exit(0);
})().catch((e) => { console.error(e?.message || e); process.exit(1); });
