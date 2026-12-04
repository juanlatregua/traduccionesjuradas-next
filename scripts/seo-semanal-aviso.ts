import { readFileSync } from "node:fs";
import { sendMail } from "../lib/azure-mail";

const [file, pr] = process.argv.slice(2);
const resumen = readFileSync(file, "utf8");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const cabecera = pr ? `Decidido y aplicado: ${pr}` : "Esta semana no se ha cambiado nada en la web (ver por qué abajo).";

sendMail({
  to: "hola@traduccionesjuradas.net",
  subject: `SEO semanal ${file.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? ""} — ${pr ? "cambio aplicado" : "sin cambios"}`,
  text: `${cabecera}\n\n${resumen}`,
  html: `<p><strong>${esc(cabecera)}</strong></p><pre style="white-space:pre-wrap;font-family:inherit">${esc(resumen)}</pre>`,
}).then(() => console.log("aviso enviado"), (err) => console.error("aviso falló", err));
