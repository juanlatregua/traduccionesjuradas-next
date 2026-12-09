// Textos del aviso de entrega al cliente (email y WhatsApp). Puro: sin Prisma ni envío.

export type DeliveryLang = "es" | "fr" | "en";

export const DEFAULT_REVIEW_URL = "https://www.google.com/maps?cid=1858671208989418611";

export function getReviewUrl(): string {
  const env = (process.env.NEXT_PUBLIC_GOOGLE_REVIEWS_URL_TJ || "").trim();
  return env.startsWith("http") ? env : DEFAULT_REVIEW_URL;
}

// Alias de email («alejandrosilvera7»): una sola palabra igual a la parte local del email.
export function isEmailAlias(name: string | null | undefined, email: string | null | undefined): boolean {
  const n = (name || "").trim().toLowerCase();
  const local = (email || "").split("@")[0].trim().toLowerCase();
  return !!n && !/\s/.test(n) && n === local;
}

// Nombre para saludar: sin espacios sobrantes ni signos de saludo, y vacío si es un alias de email.
export function greetingName(name: string | null | undefined, email?: string | null): string {
  const n = (name || "").replace(/\s+/g, " ").replace(/^[\s,:;]+|[\s,:;]+$/g, "");
  return isEmailAlias(n, email) ? "" : n;
}

export function toDeliveryLang(locale: string | null | undefined): DeliveryLang {
  return locale === "fr" ? "fr" : locale === "en" ? "en" : "es";
}

// Texto que ocupa el nº de factura en la vista previa cuando aún no se ha emitido.
export const INVOICE_NUMBER_PLACEHOLDER = "(nº al emitir)";

// Con número, rellena el hueco; sin él, quita la frase entera de la factura.
export function resolveInvoicePlaceholder(message: string, invoiceNumber: string | null): string {
  if (invoiceNumber) return message.split(INVOICE_NUMBER_PLACEHOLDER).join(invoiceNumber);
  return message
    .replace(new RegExp(` (?:y la factura|et la facture|and invoice) ${INVOICE_NUMBER_PLACEHOLDER.replace(/[()]/g, "\\$&")}`, "g"), "")
    .split(INVOICE_NUMBER_PLACEHOLDER)
    .join("");
}

export const DELIVERY_SIGNATURE = "Juan Silva — TraduccionesJuradas.net";
// Pares sin francés: firma la casa, sin el nombre de Juan (feedback 1-dic).
export const HOUSE_DELIVERY_SIGNATURE = "El equipo de TraduccionesJuradas.net";
export const deliverySignature = (house?: boolean) => (house ? HOUSE_DELIVERY_SIGNATURE : DELIVERY_SIGNATURE);

// «Buenas tardes» a partir de las 13:00 hora de Madrid (Juan, 28-oct-2026).
export function spanishGreeting(now: Date = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h < 13 ? "Buenos días" : "Buenas tardes";
}

const COPY = {
  es: {
    hello: (n: string, now?: Date) => (n ? `${spanishGreeting(now)}, ${n}:` : `${spanishGreeting(now)}:`),
    attached: (ref: string, inv: string) => `Le adjunto la traducción jurada${inv ? ` y la factura ${inv}` : ""} del pedido ${ref}.`,
    corrected: (ref: string) => `Le adjunto la traducción corregida del pedido ${ref}.`,
    here: (ref: string) => `Aquí tiene la traducción jurada del pedido ${ref}`,
    verify: "Seguridad: si el PDF va firmado electrónicamente, puede comprobar su validez en «Validar Firma», el servicio del Gobierno de España: https://valide.redsara.es",
    review: (url: string) => `Si le ha sido útil, nos ayuda mucho su valoración en Google: ${url}`,
    bye: "Un saludo,",
    subject: (ref: string, c: boolean) => `Traducción jurada${c ? " corregida" : ""} — pedido ${ref}`,
    download: "Descarga",
    tooBig: "Estos documentos pesan demasiado para ir adjuntos; puede descargarlos aquí:",
  },
  fr: {
    hello: (n: string, _now?: Date) => (n ? `Bonjour ${n},` : "Bonjour,"),
    attached: (ref: string, inv: string) => `Veuillez trouver ci-joint la traduction assermentée${inv ? ` et la facture ${inv}` : ""} de la commande ${ref}.`,
    corrected: (ref: string) => `Veuillez trouver ci-joint la traduction corrigée de la commande ${ref}.`,
    here: (ref: string) => `Voici la traduction assermentée de la commande ${ref}`,
    verify: "Sécurité : si le PDF est signé électroniquement, vous pouvez vérifier sa validité avec « Validar Firma », le service du gouvernement espagnol : https://valide.redsara.es",
    review: (url: string) => `Si elle vous a été utile, votre avis sur Google nous aide beaucoup : ${url}`,
    bye: "Cordialement,",
    subject: (ref: string, c: boolean) => `Traduction assermentée${c ? " corrigée" : ""} — commande ${ref}`,
    download: "Téléchargement",
    tooBig: "Ces documents sont trop volumineux pour être joints ; vous pouvez les télécharger ici :",
  },
  en: {
    hello: (n: string, _now?: Date) => (n ? `Hello ${n},` : "Hello,"),
    attached: (ref: string, inv: string) => `Please find attached the sworn translation${inv ? ` and invoice ${inv}` : ""} for order ${ref}.`,
    corrected: (ref: string) => `Please find attached the corrected translation for order ${ref}.`,
    here: (ref: string) => `Here is the sworn translation for order ${ref}`,
    verify: 'Security: if the PDF is electronically signed, you can check its validity with "Validar Firma", the Spanish Government service: https://valide.redsara.es',
    review: (url: string) => `If it was useful, a Google review helps us a lot: ${url}`,
    bye: "Kind regards,",
    subject: (ref: string, c: boolean) => `Sworn translation${c ? " (corrected)" : ""} — order ${ref}`,
    download: "Download",
    tooBig: "These documents are too large to attach; you can download them here:",
  },
} as const;

export function deliverySubject(lang: DeliveryLang, reference: string, correction = false): string {
  return COPY[lang].subject(reference, correction);
}

// Texto plano del email de entrega. La factura solo se nombra si existe.
export function buildDeliveryText(input: {
  lang: DeliveryLang;
  name?: string | null;
  reference: string;
  invoiceNumber?: string | null;
  correction?: boolean;
  reviewUrl: string;
  now?: Date;
  house?: boolean;
}): string {
  const c = COPY[input.lang];
  const inv = input.correction ? "" : (input.invoiceNumber || "").trim();
  return [
    c.hello(greetingName(input.name), input.now),
    input.correction ? c.corrected(input.reference) : c.attached(input.reference, inv),
    c.verify,
    c.review(input.reviewUrl),
    `${c.bye}\n${deliverySignature(input.house)}`,
  ].join("\n\n");
}

// Mensaje corto para WhatsApp: enlaces a las traducciones en vez de adjuntos.
export function buildDeliveryWhatsappText(input: {
  lang?: DeliveryLang;
  name?: string | null;
  reference: string;
  files: { name: string; url?: string }[];
  reviewUrl: string;
  now?: Date;
  house?: boolean;
}): string {
  if (input.files.length === 0) return "";
  const c = COPY[input.lang || "es"];
  const links =
    input.files.length === 1
      ? `${c.here(input.reference)}: ${input.files[0].url || ""}`
      : `${c.here(input.reference)}:\n${input.files.map((f) => `• ${f.name}: ${f.url || ""}`).join("\n")}`;
  return [c.hello(greetingName(input.name), input.now), links, c.verify, c.review(input.reviewUrl), `${c.bye}\n${deliverySignature(input.house)}`].join("\n\n");
}

const BILLING_REQUEST = {
  es: (url: string) => `Para emitirle la factura necesito su pasaporte o documento de identidad (NIF/CPF) y su dirección completa. Puede indicarlos aquí y la factura le llegará por email: ${url}`,
  fr: (url: string) => `Pour émettre votre facture, j'ai besoin de votre passeport ou pièce d'identité (NIF/CPF) et de votre adresse complète. Vous pouvez les indiquer ici et la facture vous arrivera par email : ${url}`,
  en: (url: string) => `To issue your invoice I need your passport or ID document (tax ID/CPF) and your full address. You can enter them here and the invoice will be emailed to you: ${url}`,
} as const;

// Petición de datos fiscales, antes de la reseña (como los enlaces de descarga).
export function appendBillingRequest(text: string, lang: DeliveryLang, url: string | null | undefined): string {
  if (!url) return text;
  const parts = text.split("\n\n");
  parts.splice(Math.max(parts.length - 2, 1), 0, BILLING_REQUEST[lang](url));
  return parts.join("\n\n");
}

export type DownloadLink = { url: string; name?: string | null };

// «Aliounen - 04 Boletín de notas semestre 6 (… - jurada firmada.pdf» → «Boletín de notas semestre 6 (…)».
export function documentDisplayName(filename: string): string {
  let n = filename.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/\s+/g, " ").trim();
  n = n.replace(/\s*-?\s*jurada (firmada|para firmar)$/i, "").trim();
  n = n.replace(/^[^-\d]{1,40}\s-\s\d{1,2}\s+/, "");
  const open = (n.match(/\(/g) || []).length - (n.match(/\)/g) || []).length;
  if (open > 0) n += ")".repeat(open);
  return n;
}

// Si algún adjunto no pudo ir en el correo, su enlace se añade antes de la reseña:
// una frase que lo explica y una línea «• Nombre <url>» por documento (en HTML, el nombre es el enlace).
export function appendDownloadLinks(text: string, lang: DeliveryLang, links: (string | DownloadLink)[]): string {
  if (links.length === 0) return text;
  const lines = links.map((l) => {
    const { url, name } = typeof l === "string" ? { url: l, name: null } : l;
    const label = (name && documentDisplayName(name)) || COPY[lang].download;
    return `• ${label} <${url}>`;
  });
  const block = [COPY[lang].tooBig, ...lines].join("\n");
  const parts = text.split("\n\n");
  parts.splice(Math.max(parts.length - 2, 1), 0, block);
  return parts.join("\n\n");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Texto plano → HTML del cuerpo (párrafos, saltos de línea y enlaces).
export function deliveryTextToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => {
      const html = escapeHtml(p.trim())
        .replace(/^• (.+?) &lt;(https?:\/\/[^\s&]+)&gt;$/gm, '• <a href="$2">$1</a>')
        .replace(/(?<!href=")(https?:\/\/[^\s<"]+)/g, '<a href="$1">$1</a>')
        .replace(/\n/g, "<br>");
      return `<p style="margin:0 0 14px 0;">${html}</p>`;
    })
    .join("");
}

// Número de factura que la IA debe conservar: ninguno en una corrección (no lleva factura)
// ni mientras aún no se ha emitido (solo hay el hueco «(nº al emitir)»).
export function requiredInvoiceNumber(invoiceRef: string | null, correction: boolean): string | null {
  return correction || !invoiceRef || invoiceRef === INVOICE_NUMBER_PLACEHOLDER ? null : invoiceRef;
}

export type RequiredDeliveryData = {
  reference: string;
  invoiceNumber: string | null;
  reviewUrl: string;
  signature?: string;
};

// Datos que la IA no puede tocar al reescribir el mensaje de entrega.
export function missingRequiredData(text: string, req: RequiredDeliveryData): string[] {
  const missing: string[] = [];
  if (!text.includes(req.reference)) missing.push("número de pedido");
  if (req.invoiceNumber && !text.includes(req.invoiceNumber)) missing.push("número de factura");
  if (!text.includes(req.reviewUrl)) missing.push("enlace de reseña");
  if (!text.includes(req.signature ?? DELIVERY_SIGNATURE)) missing.push("firma");
  return missing;
}

export const AI_REQUIRED_DATA_ERROR = "La IA ha quitado un dato obligatorio; no se ha aplicado";

// Instrucción para la IA: la del staff + lo que debe conservar sin cambios.
export function buildDeliveryAiInstruction(instruction: string, req: RequiredDeliveryData): string {
  const keep = [
    `el número de pedido ${req.reference}`,
    req.invoiceNumber ? `el número de factura ${req.invoiceNumber}` : "",
    `la URL de reseña de Google ${req.reviewUrl}`,
    `la firma «${req.signature ?? DELIVERY_SIGNATURE}»`,
  ].filter(Boolean);
  return `${instruction.trim() || "Mejora el texto manteniéndolo breve y cordial."}\n\nConserva SIN CAMBIOS, tal cual: ${keep.join("; ")}. No inventes datos ni añadas enlaces.${req.invoiceNumber ? "" : " No menciones ninguna factura."}`;
}

export const AI_LANGUAGES = ["Español", "Français", "English", "Português", "Deutsch", "Italiano"] as const;

export function translateInstruction(language: string): string {
  return `Traduce el mensaje a ${language}, mismo tono breve y cordial, usted.`;
}

const INVOICE_ONLY = {
  es: {
    line: (ref: string, n: string) => `Le adjunto la factura ${n} del pedido ${ref}.`,
    subject: (ref: string, n: string) => `Factura ${n} — pedido ${ref}`,
  },
  fr: {
    line: (ref: string, n: string) => `Veuillez trouver ci-joint la facture ${n} de la commande ${ref}.`,
    subject: (ref: string, n: string) => `Facture ${n} — commande ${ref}`,
  },
  en: {
    line: (ref: string, n: string) => `Please find attached invoice ${n} for order ${ref}.`,
    subject: (ref: string, n: string) => `Invoice ${n} — order ${ref}`,
  },
} as const;

// Aviso de «solo factura»: sin traducción, con reseña y firma.
export function buildInvoiceOnlyText(input: {
  lang: DeliveryLang;
  name?: string | null;
  reference: string;
  invoiceNumber: string;
  reviewUrl: string;
  now?: Date;
  house?: boolean;
}): string {
  const c = COPY[input.lang];
  return [
    c.hello(greetingName(input.name), input.now),
    INVOICE_ONLY[input.lang].line(input.reference, input.invoiceNumber),
    c.review(input.reviewUrl),
    `${c.bye}\n${deliverySignature(input.house)}`,
  ].join("\n\n");
}

export function invoiceOnlySubject(lang: DeliveryLang, reference: string, invoiceNumber: string): string {
  return INVOICE_ONLY[lang].subject(reference, invoiceNumber);
}
