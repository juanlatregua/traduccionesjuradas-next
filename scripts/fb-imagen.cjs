// Imagen 1080x1080 con la marca para redes. node scripts/fb-imagen.cjs <salida.png> "<título línea 1>" "<título línea 2>" "<subtítulo>" "<pie>"
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");
const [out, t1, t2 = "", sub = "", foot = ""] = process.argv.slice(2);
if (!out || !t1) { console.error("uso: fb-imagen.cjs salida.png título1 [título2] [subtítulo] [pie]"); process.exit(1); }
const iso = fs.readFileSync(path.join(__dirname, "../public/brand/isotipo.svg"), "utf8")
  .replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<title>.*?<\/title>/, "").replace(/#1A2E4A/g, "#FFFFFF");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
 <rect width="1080" height="1080" fill="#1A2E4A"/><rect y="1040" width="1080" height="40" fill="#B8922A"/>
 <g transform="translate(80,80) scale(1.3)">${iso}</g>
 <text x="80" y="470" font-family="Georgia, serif" font-size="84" fill="#FFFFFF">${esc(t1)}</text>
 <text x="80" y="570" font-family="Georgia, serif" font-size="84" fill="#FFFFFF">${esc(t2)}</text>
 <rect x="80" y="625" width="120" height="6" fill="#B8922A"/>
 <text x="80" y="720" font-family="Helvetica, Arial, sans-serif" font-size="46" fill="#E8D5A3">${esc(sub)}</text>
 <text x="80" y="800" font-family="Helvetica, Arial, sans-serif" font-size="34" fill="#C9D3E0">${esc(foot)}</text>
 <text x="80" y="975" font-family="Helvetica, Arial, sans-serif" font-size="38" font-weight="bold" fill="#FFFFFF">traduccionesjuradas.net</text>
 <text x="1000" y="975" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#C9D3E0">Traductor jurado · MAEC</text></svg>`;
sharp(Buffer.from(svg)).png().toFile(out).then(() => console.log(out));
