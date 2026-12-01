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

/** Minúsculas, sin acentos ni signos y espacios colapsados: «DE SOUZA VILELA» = «de Souza Vilela». */
export const normJuradoName = (s: string | null | undefined) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Solo coincidencia exacta tras normalizar: «María López» no es «Ana María López García». */
export function sameJuradoName(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normJuradoName(a);
  return !!na && na === normJuradoName(b);
}

/** El nº de jurado de un colaborador por nombre; solo si hay uno inequívoco. */
export function swornNumberFor(name: string | null | undefined, collaborators: CollaboratorRef[]): string | null {
  const nums = new Set(collaborators.filter((c) => c.swornNumber?.trim() && sameJuradoName(c.fullName, name)).map((c) => c.swornNumber!.trim()));
  return nums.size === 1 ? [...nums][0] : null;
}

const CASA_FR = CASA_LANGS.fr;
const JUAN_NAMES = new Set(["juan silva", "juan silva moreno"]);
const isJuanName = (name: string | null | undefined) => JUAN_NAMES.has(normJuradoName(name));

/** Fila → colaborador por nombre → jurado de la casa en pares con francés. Fuera de francés nunca Juan. */
export function resolveJurado(q: JuradoInput, collaborators: CollaboratorRef[] = []): QuoteJurado {
  const french = includesFrench(q.sourceLang, q.targetLang);
  const casa: QuoteJurado = { name: CASA_FR.nombre, maec: CASA_FR.maec, source: "casa", complete: true };
  const rowName = q.translatorName?.trim() || null;
  const lavoriName = q.lavoriMiembroNombre?.trim() || null;
  if (french && rowName && isJuanName(rowName)) return casa;
  let name = rowName || lavoriName;
  let maec = name ? q.translatorMaec?.trim() || null : null;
  let source: JuradoSource | null = rowName ? "quote" : lavoriName ? "lavori" : null;
  if (name && !maec) {
    maec = swornNumberFor(name, collaborators);
    if (maec && source === "quote") source = "collaborator";
  }
  if (!french && isJuanName(name)) {
    name = null;
    maec = null;
    source = null;
  }
  if (!name && french) return casa;
  return { name, maec, source, complete: Boolean(name && maec) };
}

type JuradoCopy = {
  signs: (name: string, maec: string | null) => string;
  pending: string;
  verify: string;
};

// Sin nº no se afirma el nombramiento del MAEC (p. ej. acreditación UE): solo «Traductor/a: X».
export const JURADO_COPY: Record<PublicLang, JuradoCopy> = {
  es: {
    signs: (n, m) => (m ? `La traducción la firma ${n}, traductor/a-intérprete jurado/a nº ${m} del MAEC.` : `Traductor/a: ${n}.`),
    pending: "Lo firma un traductor-intérprete jurado nombrado por el MAEC. Si desea conocer su nombre y número antes de pagar, respóndanos a este mensaje.",
    verify: "Compruébelo en el listado oficial del Ministerio de Asuntos Exteriores",
  },
  en: {
    signs: (n, m) => (m ? `The translation is signed by ${n}, sworn translator-interpreter MAEC no. ${m}.` : `Translator: ${n}.`),
    pending: "It is signed by a sworn translator-interpreter appointed by the Spanish Ministry of Foreign Affairs (MAEC). If you would like to know their name and number before paying, just reply to this message.",
    verify: "Check it in the official list of the Spanish Ministry of Foreign Affairs",
  },
  fr: {
    signs: (n, m) => (m ? `La traduction est signée par ${n}, traducteur/trice-interprète assermenté(e) n° ${m} du MAEC.` : `Traducteur/trice : ${n}.`),
    pending: "Elle est signée par un traducteur-interprète assermenté nommé par le MAEC. Si vous souhaitez connaître son nom et son numéro avant de payer, répondez-nous à ce message.",
    verify: "Vérifiez-le dans la liste officielle du ministère espagnol des Affaires étrangères",
  },
  pt: {
    signs: (n, m) => (m ? `A tradução é assinada por ${n}, tradutor(a) juramentado(a) n.º ${m} do MAEC.` : `Tradutor(a): ${n}.`),
    pending: "É assinada por um tradutor juramentado nomeado pelo MAEC. Se quiser saber o nome e o número antes de pagar, responda a esta mensagem.",
    verify: "Confira na lista oficial do Ministério das Relações Exteriores da Espanha",
  },
  it: {
    signs: (n, m) => (m ? `La traduzione è firmata da ${n}, traduttore/trice-interprete giurato/a n. ${m} del MAEC.` : `Traduttore/trice: ${n}.`),
    pending: "È firmata da un traduttore-interprete giurato nominato dal MAEC. Se desidera conoscerne nome e numero prima di pagare, risponda a questo messaggio.",
    verify: "Lo verifichi nell'elenco ufficiale del Ministero degli Esteri spagnolo",
  },
  de: {
    signs: (n, m) => (m ? `Die Übersetzung unterzeichnet ${n}, vereidigte/r Übersetzer/in Nr. ${m} (MAEC).` : `Übersetzer/in: ${n}.`),
    pending: "Sie wird von einer/einem vom spanischen Außenministerium (MAEC) ernannten vereidigten Übersetzer/in unterzeichnet. Wenn Sie Name und Nummer vor der Zahlung erfahren möchten, antworten Sie einfach auf diese Nachricht.",
    verify: "Prüfen Sie es in der offiziellen Liste des spanischen Außenministeriums",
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

type LavoriJuradoEvent = { nombre?: unknown; nombreLegal?: unknown; acreditacion?: unknown; maec?: unknown };
type QuoteJuradoState = { translatorName: string | null; translatorMaec: string | null; lavoriMiembroNombre: string | null };

/** Datos del jurado que manda lavori (precio_propuesto / encargo_aceptado): el nº solo con acreditación MAEC. */
export function lavoriJuradoFromDatos(d: Record<string, unknown>): { nombre: string | null; nombreLegal: string | null; maec: string | null } {
  const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "") || null;
  const ev: LavoriJuradoEvent = { nombre: d.miembroNombre, nombreLegal: d.miembroNombreLegal, acreditacion: d.miembroAcreditacion, maec: d.miembroMaec };
  return { nombre: str(ev.nombre), nombreLegal: str(ev.nombreLegal), maec: str(ev.acreditacion)?.toLowerCase() === "maec" ? str(ev.maec) : null };
}

/** Qué guardar en el presupuesto. Nunca translatorName (lo marca como traductor externo y el pago no abre
 * encargo en lavori); el nº solo si el jurado del evento es el del presupuesto, y sin pisar uno distinto. */
export function planLavoriJurado(
  q: QuoteJuradoState,
  ev: { nombre: string | null; nombreLegal: string | null; maec: string | null },
  opts: { aceptado: boolean }
): { data: { translatorMaec?: string; lavoriMiembroNombre?: string }; conflict: { actual: string; lavori: string } | null } {
  const none = { data: {}, conflict: null };
  if (!ev.nombre) return none;
  const isHim = (n: string | null) => sameJuradoName(n, ev.nombre) || sameJuradoName(n, ev.nombreLegal);
  const holder = q.translatorName?.trim() || q.lavoriMiembroNombre?.trim() || null;
  if (holder && !isHim(holder)) return none;
  const data: { translatorMaec?: string; lavoriMiembroNombre?: string } = {};
  if (!holder) {
    if (!opts.aceptado) return none;
    data.lavoriMiembroNombre = ev.nombre;
  }
  const actual = q.translatorMaec?.trim() || null;
  if (ev.maec && actual && actual !== ev.maec) return { data, conflict: { actual, lavori: ev.maec } };
  if (ev.maec && !actual) data.translatorMaec = ev.maec;
  return { data, conflict: null };
}
