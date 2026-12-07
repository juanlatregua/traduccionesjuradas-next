import type { Reading } from "../lectura/index.ts";
import type { ReviewCode } from "../lectura/assess.ts";
import type { DocumentType, ModelReading, Part } from "../lectura/schema.ts";
import { cleanLabelText, cleanTypeLabel } from "../lectura/label.ts";

export type RefArchivo = { archivo: number; pagina: number | null; entrada?: string };
export type Linea = {
  documentoId: string;
  tipo: DocumentType;
  etiqueta: string;
  titular: string | null;
  paginas: number;
  palabras: number;
  archivos: RefArchivo[];
  par: string | null;
  apostilla: { presente: boolean; numero: string | null };
  duda: string | null;
};
export type Salida = {
  lineas: Linea[];
  noTraducir: { archivos: RefArchivo[]; motivo: string }[];
  duplicados: { archivos: RefArchivo[]; duplicadoDe: string | null }[];
  dudas: { tipo: ModelReading["questions"][number]["kind"]; documentoId: string | null; texto: string }[];
  plazo: { fechaCliente: string | null; propuesto: null };
  respuestaCliente: { idioma: Idioma; asunto: string; texto: string };
  frenar: boolean;
  motivosFreno: string[];
  lectura: { costeCents: number; ms: number; modelo: string | null };
};
export type CodigoError = "demasiado_grande" | "ilegible" | "ocupado" | "timeout" | "fallo_lectura" | "interrumpida";
export type ErrorLectura = { codigo: CodigoError; motivo: string; limite?: string; max?: number; actual?: number };
export type Resumen = { paginas: number | null; documentos: number | null; costCents: number | null; ms: number | null };

type Leida = Extract<Reading, { status: "ok" | "nothing_to_translate" }>;
type Contexto = { nombres: string[]; par: { origen: string | null; destino: string | null }; idiomaCliente: string };

/** Codes that only guard tj.net's own French tariff: lavori prices with the translator's sheet, they say nothing to it. */
const SOLO_TARIFA: ReadonlySet<ReviewCode> = new Set<ReviewCode>([
  "pair_without_tariff", "no_tariff", "per_word_price", "price_below_floor", "words_estimated_price", "words_near_threshold", "long_document",
]);

/** PreparedFile.index (1-based, ZIP entries expanded) → position in the request (0-based) and the ZIP entry, if any. */
export function origenDeArchivos(files: readonly { index: number; name: string }[], nombres: readonly string[]): Map<number, { archivo: number; entrada?: string }> {
  const out = new Map<number, { archivo: number; entrada?: string }>();
  for (const f of files) {
    const exact = nombres.indexOf(f.name);
    if (exact >= 0) {
      out.set(f.index, { archivo: exact });
      continue;
    }
    const zip = nombres.findIndex((n) => f.name.startsWith(`${n} › `));
    if (zip >= 0) out.set(f.index, { archivo: zip, entrada: f.name.slice(nombres[zip].length + 3) });
  }
  return out;
}

const refsDe = (origen: Map<number, { archivo: number; entrada?: string }>) => (parts: readonly Part[]): RefArchivo[] =>
  parts.map((p) => {
    const o = origen.get(p.fileIndex);
    return o ? { archivo: o.archivo, pagina: p.page, ...(o.entrada ? { entrada: o.entrada } : {}) } : { archivo: -1, pagina: p.page };
  });

const lang = (s: string | null | undefined) => {
  const v = (s ?? "").trim().toLowerCase();
  return /^[a-z]{2}$/.test(v) ? v : null;
};

export function salidaDeLectura(r: Leida, ctx: Contexto): Salida {
  const origen = origenDeArchivos(r.batch.files, ctx.nombres);
  const refs = refsDe(origen);
  const reading = r.reading;
  const documents = r.status === "ok" ? r.documents : [];
  const destino = ctx.par.destino ?? lang(reading.targetLang);

  const lineas: Linea[] = documents.map((d) => {
    const src = lang(d.sourceLang) ?? ctx.par.origen;
    return {
      documentoId: d.id,
      tipo: d.type,
      etiqueta: cleanTypeLabel(d.typeLabelEs) || "Documento",
      titular: cleanLabelText(d.holder) || null,
      paginas: d.pageCount,
      palabras: d.words,
      archivos: refs([...d.parts, ...(d.annexes ?? []).flatMap((a) => a.parts), ...(d.apostille?.parts ?? [])]),
      par: src && destino ? `${src}>${destino}`.toUpperCase() : null,
      apostilla: { presente: d.apostille !== null, numero: d.apostille?.number ?? null },
      duda: reading.questions.find((q) => q.aboutDocumentId === d.id)?.textEs ?? null,
    };
  });

  const usedBy = (fileIndex: number) => documents.find((d) => [...d.parts, ...(d.apostille?.parts ?? [])].some((p) => p.fileIndex === fileIndex))?.id ?? null;
  const duplicados = [
    ...reading.duplicates.map((d) => ({ archivos: refs(d.parts), duplicadoDe: d.duplicateOf.documentId })),
    ...r.batch.duplicateFiles.map((f) => {
      const i = ctx.nombres.indexOf(f.name);
      return { archivos: [{ archivo: i, pagina: null }], duplicadoDe: usedBy(f.exactDuplicateOf) };
    }),
  ];

  const motivosFreno = [
    ...r.assessment.reasons
      .filter((x) => !SOLO_TARIFA.has(x.code) && x.code !== "questions" && x.code !== "skipped_files")
      .map((x) => (x.documentId ? `${x.documentId}: ${x.detail}` : x.detail)),
    ...reading.questions.map((q) => `duda ${q.kind}${q.aboutDocumentId ? ` (${q.aboutDocumentId})` : ""}: ${q.textEs}`),
    ...r.batch.skipped.map((s) => `no se pudo abrir «${s.name}»: ${s.reasonEs}`),
  ];

  const idioma = idiomaRespuesta(ctx.idiomaCliente);
  return {
    lineas,
    noTraducir: reading.notToTranslate.map((n) => ({ archivos: refs(n.parts), motivo: n.reason })),
    duplicados,
    dudas: reading.questions.map((q) => ({ tipo: q.kind, documentoId: q.aboutDocumentId, texto: q.textEs })),
    plazo: { fechaCliente: reading.deadline, propuesto: null },
    respuestaCliente: respuestaCliente(idioma, lineas, reading.questions.map((q) => q.textEs), reading.deadline),
    frenar: motivosFreno.length > 0,
    motivosFreno,
    lectura: { costeCents: r.cost.eurCents, ms: r.ms, modelo: r.servedBy[0] ?? r.usages[0]?.model ?? null },
  };
}

export function resumenDe(r: Reading): Resumen {
  if (!("batch" in r) || !("cost" in r)) return { paginas: null, documentos: null, costCents: null, ms: null };
  return { paginas: r.batch.pages.length, documentos: r.status === "ok" ? r.documents.length : r.status === "nothing_to_translate" ? 0 : null, costCents: r.cost.eurCents, ms: r.ms };
}

const LIMITE: Record<"files" | "pages" | "bytes", string> = { files: "archivos", pages: "paginas", bytes: "bytes" };

export function errorDeLectura(r: Exclude<Reading, Leida>): ErrorLectura {
  switch (r.status) {
    case "too_large":
      return { codigo: "demasiado_grande", motivo: r.reasonEs, limite: LIMITE[r.limit], max: r.max, actual: r.actual };
    case "empty":
      return { codigo: "ilegible", motivo: [r.reasonEs, ...r.skipped.map((s) => `«${s.name}»: ${s.reasonEs}`)].join(" ").slice(0, 1000) };
    case "busy":
      return { codigo: "ocupado", motivo: r.reasonEs };
    case "refused":
      return { codigo: "fallo_lectura", motivo: "El modelo se ha negado a leer el lote." };
    case "truncated":
      return { codigo: "fallo_lectura", motivo: "La lectura se cortó antes de terminar." };
    case "invalid":
      return { codigo: "fallo_lectura", motivo: "La lectura no salió coherente tras dos intentos." };
    case "error":
      return { codigo: r.error.kind === "timeout" ? "timeout" : "fallo_lectura", motivo: `Fallo al leer (${r.error.kind}).` };
  }
}

export type Idioma = "es" | "fr" | "en";
export const idiomaRespuesta = (s: string | null | undefined): Idioma => (s === "fr" || s === "en" ? s : "es");

const ETIQUETA: Record<"fr" | "en", Record<DocumentType, string>> = {
  fr: {
    birth_certificate: "Acte de naissance", marriage_certificate: "Acte de mariage", death_certificate: "Acte de décès", divorce_decree: "Jugement de divorce",
    criminal_record: "Extrait de casier judiciaire", passport: "Passeport", id_card: "Carte d'identité", degree: "Diplôme", transcript: "Relevé de notes",
    grades: "Bulletin de notes", contract: "Contrat", power_of_attorney: "Procuration", company_registration: "Extrait d'immatriculation de société",
    payslip: "Bulletin de salaire", tax_return: "Déclaration d'impôts", bank_statement: "Relevé bancaire", medical_report: "Rapport médical", apostille: "Apostille", other: "Document",
  },
  en: {
    birth_certificate: "Birth certificate", marriage_certificate: "Marriage certificate", death_certificate: "Death certificate", divorce_decree: "Divorce decree",
    criminal_record: "Criminal record certificate", passport: "Passport", id_card: "Identity card", degree: "Degree certificate", transcript: "Academic transcript",
    grades: "Grade report", contract: "Contract", power_of_attorney: "Power of attorney", company_registration: "Company registration certificate",
    payslip: "Payslip", tax_return: "Tax return", bank_statement: "Bank statement", medical_report: "Medical report", apostille: "Apostille", other: "Document",
  },
};

const TEXTOS: Record<Idioma, {
  asunto: string; saludo: string; intro: (n: number) => string; ninguno: string; paginas: (n: number) => string; apostilla: string;
  dudas: string; fecha: (n: number) => string; fechaDada: (f: string) => string; cierre: string;
}> = {
  es: {
    asunto: "Presupuesto de traducción jurada",
    saludo: "Hola:",
    intro: (n) => (n === 1 ? "Gracias por su mensaje. Hemos revisado el documento que nos ha enviado:" : `Gracias por su mensaje. Hemos revisado los ${n} documentos que nos ha enviado:`),
    ninguno: "Gracias por su mensaje. En los archivos que nos ha enviado no hemos encontrado ningún documento que haya que traducir.",
    paginas: (n) => `${n} ${n === 1 ? "página" : "páginas"}`,
    apostilla: ", con apostilla",
    dudas: "Antes de confirmarlo, necesitamos que nos aclare lo siguiente:",
    fecha: (n) => `¿Para qué fecha necesita ${n === 1 ? "la traducción" : "las traducciones"}?`,
    fechaDada: (f) => `Tomamos nota de la fecha que nos indica: ${f}.`,
    cierre: "Quedamos a su disposición.\nUn saludo,",
  },
  fr: {
    asunto: "Devis de traduction assermentée",
    saludo: "Bonjour,",
    intro: (n) => (n === 1 ? "Merci pour votre message. Nous avons examiné le document que vous nous avez envoyé :" : `Merci pour votre message. Nous avons examiné les ${n} documents que vous nous avez envoyés :`),
    ninguno: "Merci pour votre message. Nous n'avons trouvé aucun document à traduire dans les fichiers que vous nous avez envoyés.",
    paginas: (n) => `${n} page${n === 1 ? "" : "s"}`,
    apostilla: ", avec apostille",
    dudas: "Avant de le confirmer, merci de nous préciser les points suivants :",
    fecha: (n) => `Pour quelle date avez-vous besoin de ${n === 1 ? "la traduction" : "les traductions"} ?`,
    fechaDada: (f) => `Nous prenons note de la date que vous nous indiquez : ${f}.`,
    cierre: "Nous restons à votre disposition.\nBien cordialement,",
  },
  en: {
    asunto: "Sworn translation quote",
    saludo: "Hello,",
    intro: (n) => (n === 1 ? "Thank you for your message. We have reviewed the document you sent us:" : `Thank you for your message. We have reviewed the ${n} documents you sent us:`),
    ninguno: "Thank you for your message. We have not found any document to translate in the files you sent us.",
    paginas: (n) => `${n} page${n === 1 ? "" : "s"}`,
    apostilla: ", with apostille",
    dudas: "Before we confirm it, could you please clarify the following:",
    fecha: (n) => `By what date do you need ${n === 1 ? "the translation" : "the translations"}?`,
    fechaDada: (f) => `We note the date you have given us: ${f}.`,
    cierre: "We remain at your disposal.\nKind regards,",
  },
};

const fechaLegible = (f: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f.trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : f.trim();
};

/** Deterministic draft: no brand names, the translator signs; {{PRESUPUESTO}} is where lavori puts the priced lines. */
export function respuestaCliente(idioma: Idioma, lineas: readonly Linea[], preguntas: readonly string[], fechaCliente: string | null): Salida["respuestaCliente"] {
  const t = TEXTOS[idioma];
  const etiqueta = (l: Linea) => (idioma === "es" ? l.etiqueta : ETIQUETA[idioma][l.tipo]);
  const partes: string[] = [t.saludo, ""];
  if (lineas.length === 0) partes.push(t.ninguno);
  else {
    partes.push(t.intro(lineas.length));
    for (const l of lineas) partes.push(`- ${etiqueta(l)}${l.titular ? ` (${l.titular})` : ""}: ${t.paginas(l.paginas)}${l.apostilla.presente ? t.apostilla : ""}`);
  }
  partes.push("", "{{PRESUPUESTO}}");
  if (preguntas.length > 0) partes.push("", t.dudas, ...preguntas.map((p) => `- ${p}`));
  partes.push("", fechaCliente?.trim() ? t.fechaDada(fechaLegible(fechaCliente)) : t.fecha(Math.max(1, lineas.length)));
  partes.push("", t.cierre);
  return { idioma, asunto: t.asunto, texto: partes.join("\n") };
}
