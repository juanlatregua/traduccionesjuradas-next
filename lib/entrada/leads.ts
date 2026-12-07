// Una entrada = un lead para el vigía y el aviso de SLA, cruzado con su caso. Sus archivos (DocumentAnalysis
// «entrada:<id>») no cuentan como leads sueltos, y una entrada «sin jurado» no es un lead que recuperar.
import { sessionKeyOf } from "./store.ts";
import { abs, hrefCaso, hrefConstructor } from "../staff-links.ts";

export const ENTRADA_SESSION_PREFIX = "entrada:";
const SITE = "https://www.traduccionesjuradas.net";

export type EntradaParaLead = {
  id: string;
  estado: string;
  casoId: string | null;
  email: string | null;
  phone9: string | null;
  nombre: string | null;
  sourceLang: string | null;
  targetLang: string | null;
  urgency: string | null;
  neededBy: Date | null;
  createdAt: Date;
  files: { name: string; sha256: string | null }[];
};

export type EntradaLead = {
  clientEmail: string | null;
  clientName: string | null;
  clientPhone: string | null;
  sessionToken: string;
  fileHash: string | null;
  fileName: string;
  documentType: null;
  sourceLanguage: string | null;
  targetLanguage: string | null;
  estimatedWords: null;
  quoteAmount: null;
  marketingConsent: boolean;
  createdAt: Date;
  urgency: string | null;
  neededBy: Date | null;
  link: string;
  casoId: string | null;
  noJurado: boolean;
  hasFiles: boolean;
};

/** `all` (AVISO_NO_PRESUPUESTABLES=on): también «sin jurado» y sin documentos, que el aviso marca como no presupuestables. */
export function entradaLeads(entradas: EntradaParaLead[], opts: { all?: boolean } = {}): EntradaLead[] {
  return entradas
    .filter((e) => e.estado !== "prueba" && (e.email || e.phone9) && (opts.all || (e.estado !== "sin_jurado" && e.files.length > 0)))
    .map((e) => ({
      clientEmail: e.email,
      clientName: e.nombre,
      clientPhone: e.phone9,
      sessionToken: sessionKeyOf(e.id),
      fileHash: e.files.find((f) => f.sha256)?.sha256 ?? null,
      fileName: e.files.length === 0 ? "sin archivos" : e.files.length === 1 ? e.files[0].name : `${e.files.length} archivos`,
      documentType: null,
      sourceLanguage: e.sourceLang,
      targetLanguage: e.targetLang ?? "unknown",
      estimatedWords: null,
      quoteAmount: null,
      marketingConsent: true,
      createdAt: e.createdAt,
      urgency: e.urgency,
      neededBy: e.neededBy,
      casoId: e.casoId,
      noJurado: e.estado === "sin_jurado",
      hasFiles: e.files.length > 0,
      link: e.casoId ? abs(hrefCaso(e.casoId), SITE) : abs(hrefConstructor({ session: sessionKeyOf(e.id) }), SITE),
    }));
}

/** Funnel: one entrada counts once whatever its number of files. analizado = it was read; lead = it left a contact. */
export function entradaFunnel(entradas: { loteId: string | null; email: string | null; phone9: string | null; files: number }[]): { analizado: number; lead: number } {
  const withFiles = entradas.filter((e) => e.files > 0);
  return { analizado: withFiles.filter((e) => e.loteId).length, lead: withFiles.filter((e) => e.email || e.phone9).length };
}
