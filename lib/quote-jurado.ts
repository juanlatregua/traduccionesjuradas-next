// Quién firma el presupuesto (orden de Juan 1-dic-2026): nombre + nº de jurado + enlace al
// listado oficial del MAEC en email, PDF y /q. Puro: sin Prisma.
import { CASA_LANGS } from "./lavori-bridge.ts";
import { includesFrench } from "./price-request-ack.ts";
import { pickPublicLang, type PublicLang } from "./quote-public-i18n.ts";

export const MAEC_LISTADO_URL = "https://www.exteriores.gob.es/es/ServiciosAlCiudadano/Paginas/Traductores-Interpretes-Jurados.aspx";

export type JuradoSource = "quote" | "collaborator" | "lavori" | "casa";
export type QuoteJurado = { name: string | null; maec: string | null; source: JuradoSource | null; complete: boolean };

type JuradoInput = {
  translatorName?: string | null;
  translatorMaec?: string | null;
  lavoriMiembroNombre?: string | null;
  sourceLang?: string | null;
  targetLang?: string | null;
};
type CollaboratorRef = { fullName: string; swornNumber: string | null };

const tokens = (s: string | null | undefined) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);

export function sameJuradoName(a: string | null | undefined, b: string | null | undefined): boolean {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length < 2 || tb.length < 2) return ta.length > 0 && ta.join(" ") === tb.join(" ");
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return short.every((t) => long.includes(t));
}

/** El nº de jurado de un colaborador por nombre; solo si hay uno inequívoco. */
export function swornNumberFor(name: string | null | undefined, collaborators: CollaboratorRef[]): string | null {
  const nums = new Set(collaborators.filter((c) => c.swornNumber?.trim() && sameJuradoName(c.fullName, name)).map((c) => c.swornNumber!.trim()));
  return nums.size === 1 ? [...nums][0] : null;
}

const CASA_FR = CASA_LANGS.fr;
const isJuan = (name: string | null, maec: string | null) => maec === CASA_FR.maec || sameJuradoName(name, CASA_FR.nombre);

/** Fila → colaborador por nombre → jurado de la casa en pares con francés. Fuera de francés nunca Juan. */
export function resolveJurado(q: JuradoInput, collaborators: CollaboratorRef[] = []): QuoteJurado {
  const french = includesFrench(q.sourceLang, q.targetLang);
  const rowName = q.translatorName?.trim() || null;
  const lavoriName = q.lavoriMiembroNombre?.trim() || null;
  let name = rowName || lavoriName;
  let maec = rowName ? q.translatorMaec?.trim() || null : null;
  let source: JuradoSource | null = rowName ? "quote" : lavoriName ? "lavori" : null;
  if (name && !maec) {
    maec = swornNumberFor(name, collaborators);
    if (maec && source === "quote") source = "collaborator";
  }
  if (!french && isJuan(name, maec)) {
    name = null;
    maec = null;
    source = null;
  }
  if (!name && french) {
    name = CASA_FR.nombre;
    maec = CASA_FR.maec;
    source = "casa";
  }
  return { name, maec, source, complete: Boolean(name && maec) };
}

type JuradoCopy = {
  signs: (name: string, maec: string | null) => string;
  pending: string;
  verify: string;
  title: string;
};

export const JURADO_COPY: Record<PublicLang, JuradoCopy> = {
  es: {
    signs: (n, m) => `La traducción la firma ${n}, traductor/a-intérprete jurado/a${m ? ` nº ${m} del MAEC` : " nombrado/a por el MAEC"}.`,
    pending: "Lo firma un traductor-intérprete jurado nombrado por el MAEC; le indicamos su nombre y número antes del pago.",
    verify: "Compruébelo en el listado oficial del Ministerio de Asuntos Exteriores",
    title: "Quién firma su traducción",
  },
  en: {
    signs: (n, m) => `The translation is signed by ${n}, sworn translator-interpreter${m ? ` MAEC no. ${m}` : " appointed by the Spanish Ministry of Foreign Affairs (MAEC)"}.`,
    pending: "It is signed by a sworn translator-interpreter appointed by the Spanish Ministry of Foreign Affairs (MAEC); we will give you their name and number before payment.",
    verify: "Check it in the official list of the Spanish Ministry of Foreign Affairs",
    title: "Who signs your translation",
  },
  fr: {
    signs: (n, m) => `La traduction est signée par ${n}, traducteur/trice-interprète assermenté(e)${m ? ` n° ${m} du MAEC` : " nommé(e) par le MAEC"}.`,
    pending: "Elle est signée par un traducteur-interprète assermenté nommé par le MAEC ; nous vous indiquons son nom et son numéro avant le paiement.",
    verify: "Vérifiez-le dans la liste officielle du ministère espagnol des Affaires étrangères",
    title: "Qui signe votre traduction",
  },
  pt: {
    signs: (n, m) => `A tradução é assinada por ${n}, tradutor/a-intérprete jurado/a${m ? ` n.º ${m} do MAEC` : " nomeado/a pelo MAEC"}.`,
    pending: "É assinada por um tradutor-intérprete jurado nomeado pelo MAEC; indicamos-lhe o nome e o número antes do pagamento.",
    verify: "Confirme na lista oficial do Ministério dos Negócios Estrangeiros de Espanha",
    title: "Quem assina a sua tradução",
  },
  it: {
    signs: (n, m) => `La traduzione è firmata da ${n}, traduttore/trice-interprete giurato/a${m ? ` n. ${m} del MAEC` : " nominato/a dal MAEC"}.`,
    pending: "È firmata da un traduttore-interprete giurato nominato dal MAEC; le indichiamo nome e numero prima del pagamento.",
    verify: "Lo verifichi nell'elenco ufficiale del Ministero degli Esteri spagnolo",
    title: "Chi firma la sua traduzione",
  },
  de: {
    signs: (n, m) => `Die Übersetzung unterzeichnet ${n}, beeidigte/r Übersetzer/in und Dolmetscher/in${m ? ` Nr. ${m} (MAEC)` : ", ernannt vom spanischen Außenministerium (MAEC)"}.`,
    pending: "Sie wird von einem/einer vom spanischen Außenministerium (MAEC) ernannten beeidigten Übersetzer/in unterzeichnet; Name und Nummer teilen wir Ihnen vor der Zahlung mit.",
    verify: "Prüfen Sie es in der offiziellen Liste des spanischen Außenministeriums",
    title: "Wer Ihre Übersetzung unterzeichnet",
  },
};

export function juradoSentence(lang: string | null | undefined, j: { name?: string | null; maec?: string | null }): string {
  const c = JURADO_COPY[pickPublicLang(lang)];
  return j.name?.trim() ? c.signs(j.name.trim(), j.maec?.trim() || null) : c.pending;
}

/** Línea de texto plano con el enlace al final (sin puntuación detrás, para que el autolink no la coma). */
export function juradoTextLine(lang: string | null | undefined, j: { name?: string | null; maec?: string | null }): string {
  return `${juradoSentence(lang, j)} ${JURADO_COPY[pickPublicLang(lang)].verify}: ${MAEC_LISTADO_URL}`;
}

/** Aviso al staff: par sin francés cuyo presupuesto sale sin nombre o sin número. */
export function needsJuradoAlert(q: { sourceLang?: string | null; targetLang?: string | null }, j: QuoteJurado): boolean {
  return !j.complete && !includesFrench(q.sourceLang, q.targetLang);
}

/** Mete la línea del jurado antes de la despedida: último párrafo si hay párrafos, si no la última línea. */
export function withJuradoLine(body: string, line: string): string {
  const sep = body.includes("\n\n") ? "\n\n" : "\n";
  const i = body.lastIndexOf(sep);
  return i < 0 ? `${body}\n${line}` : `${body.slice(0, i)}${sep}${line}${body.slice(i)}`;
}
