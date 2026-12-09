import { readFileSync } from "node:fs";
import { sendMail } from "../lib/azure-mail";

const [file] = process.argv.slice(2);
const resumen = readFileSync(file, "utf8");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
sendMail({
  to: "hola@traduccionesjuradas.net",
  subject: `Marketing ${file.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? ""} — hecho y pendiente de tu OK`,
  text: resumen,
  html: `<pre style="white-space:pre-wrap;font-family:inherit">${esc(resumen)}</pre>`,
}).then(() => console.log("aviso enviado"), (err) => console.error("aviso falló", err));
