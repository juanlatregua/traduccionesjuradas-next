// lib/quote-checkout-copy.ts — Lo que lee el cliente en la página de pago de Stripe.
// Stripe enseña el nombre legal (HBTJ Consultores Lingüísticos S.L.) en varios sitios:
// el texto bajo el botón dice que es la empresa de TraduccionesJuradas.net (Juan, 1-dic-2026).
import { pickPublicLang, type PublicLang } from "./quote-public-i18n.ts";

const COPY: Record<PublicLang, {
  quote: string;
  second: string;
  title: string;
  digital: string;
  paper: string;
  delivery: string;
  fromPayment: string;
  submit: string;
}> = {
  es: {
    quote: "Presupuesto",
    second: "Segundo pago",
    title: "Traducción jurada",
    digital: "PDF con firma electrónica cualificada",
    paper: "Original firmado en papel, con envío",
    delivery: "Entrega",
    fromPayment: "desde el pago",
    submit: "El cobro lo hace HBTJ Consultores Lingüísticos S.L., la empresa de TraduccionesJuradas.net. Al confirmar el pago empezamos su traducción jurada y le enviamos el recibo por email.",
  },
  en: {
    quote: "Quote",
    second: "Second payment",
    title: "Sworn translation",
    digital: "PDF with qualified electronic signature",
    paper: "Signed paper original, shipped",
    delivery: "Delivery",
    fromPayment: "from payment",
    submit: "Payment is collected by HBTJ Consultores Lingüísticos S.L., the company behind TraduccionesJuradas.net. Once payment is confirmed we start your sworn translation and email you the receipt.",
  },
  fr: {
    quote: "Devis",
    second: "Second paiement",
    title: "Traduction assermentée",
    digital: "PDF avec signature électronique qualifiée",
    paper: "Original papier signé, envoyé par courrier",
    delivery: "Livraison",
    fromPayment: "après le paiement",
    submit: "Le paiement est encaissé par HBTJ Consultores Lingüísticos S.L., la société de TraduccionesJuradas.net. Dès confirmation du paiement, nous commençons votre traduction assermentée et vous envoyons le reçu par e-mail.",
  },
  pt: {
    quote: "Orçamento",
    second: "Segundo pagamento",
    title: "Tradução juramentada",
    digital: "PDF com assinatura eletrônica qualificada",
    paper: "Original assinado em papel, com envio",
    delivery: "Entrega",
    fromPayment: "após o pagamento",
    submit: "A cobrança é feita pela HBTJ Consultores Lingüísticos S.L., a empresa do TraduccionesJuradas.net. Assim que o pagamento for confirmado, começamos sua tradução juramentada e enviamos o recibo por e-mail.",
  },
  it: {
    quote: "Preventivo",
    second: "Secondo pagamento",
    title: "Traduzione giurata",
    digital: "PDF con firma elettronica qualificata",
    paper: "Originale firmato su carta, con spedizione",
    delivery: "Consegna",
    fromPayment: "dal pagamento",
    submit: "L'incasso è effettuato da HBTJ Consultores Lingüísticos S.L., la società di TraduccionesJuradas.net. Appena confermato il pagamento iniziamo la sua traduzione giurata e le inviamo la ricevuta via e-mail.",
  },
  de: {
    quote: "Angebot",
    second: "Zweite Zahlung",
    title: "Beglaubigte Übersetzung",
    digital: "PDF mit qualifizierter elektronischer Signatur",
    paper: "Unterschriebenes Original auf Papier, mit Versand",
    delivery: "Lieferung",
    fromPayment: "ab Zahlung",
    submit: "Die Zahlung wird von HBTJ Consultores Lingüísticos S.L. eingezogen, dem Unternehmen hinter TraduccionesJuradas.net. Sobald die Zahlung bestätigt ist, beginnen wir mit Ihrer beglaubigten Übersetzung und senden Ihnen die Quittung per E-Mail.",
  },
};

function pairLabel(lang: PublicLang, source?: string | null, target?: string | null): string {
  if (!source || !target) return "";
  try {
    const dn = new Intl.DisplayNames([lang], { type: "language" });
    return `${dn.of(source) || source} → ${dn.of(target) || target}`;
  } catch {
    return `${source} → ${target}`;
  }
}

export function quoteCheckoutCopy(q: {
  quoteNumber: string;
  pdfLang?: string | null;
  sourceLang?: string | null;
  targetLang?: string | null;
  deliveryType: "DIGITAL_PDF" | "PAPER_SHIP";
  deliveryTerm?: string | null;
  paymentKind?: "balance";
}): { locale: PublicLang; name: string; description: string; submit: string } {
  const lang = pickPublicLang(q.pdfLang);
  const c = COPY[lang];
  const pair = pairLabel(lang, q.sourceLang, q.targetLang);
  const head = q.paymentKind === "balance" ? `${c.second} — ${c.quote} ${q.quoteNumber}` : `${c.quote} ${q.quoteNumber}`;
  const name = `${c.title}${pair ? ` ${pair}` : ""} · ${head}`;
  const term = q.deliveryTerm?.trim();
  const description = [q.deliveryType === "PAPER_SHIP" ? c.paper : c.digital, term ? `${c.delivery}: ${term} ${c.fromPayment}` : ""]
    .filter(Boolean)
    .join(" · ");
  return { locale: lang, name, description, submit: c.submit };
}
