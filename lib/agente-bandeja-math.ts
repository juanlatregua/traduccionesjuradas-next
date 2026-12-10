// lib/agente-bandeja-math.ts — Decisiones PURAS del agente de bandeja (emails nuevos
// de hola@ → presupuesto por el mismo hilo). Sin imports de servidor: se testea con
// node --test. La capa de BD/Graph vive en lib/agente-bandeja.ts.

import type { DocumentAnalysisResult } from "./ai/analyze-document.ts";
import { suggestClientLang } from "./client-lang.ts";
import { APOSTILLE_EXTRA_EUR, billablePages, computePagePricing, FR_DOC_MAX_PAGES } from "./pricing-engine/page-pricing.ts";
import { computeBase } from "./pricing-engine/calculator.ts";
import { frLoteReason } from "./plazo-presupuesto.ts";
import { FR_CONTRACT_1_PAGE_CENTS, FR_CONTRACT_2_PAGES_CENTS, FR_PAYSLIP_PACK_CENTS, FR_PAYSLIP_PACK_SIZE, frPayslipPackSplit, isFrPackPayslip } from "./dinero/tariff-fr.ts";

export type AgenteBandejaMode = "off" | "draft" | "fr" | "on";
export type ReplyLang = "es" | "fr" | "en";

export const CANDIDATE_WINDOW_HOURS = 48;
export const MAX_EMAILS_PER_RUN = 5;
export const MAX_DOCS = 10;
/** Tope anterior: un lote por encima (o con repetidos agrupados) solo sale en borrador. */
export const AUTOSEND_MAX_DOCS = 4;
export const MIN_TYPE_CONFIDENCE = 0.6;
export { FR_DELIVERY_TERM } from "./plazo-presupuesto.ts";
export const FR_TRANSLATOR = { name: "Juan Silva Moreno", maec: "3850" };
/** Marca del borrador mientras el agente trabaja: si la ejecución muere, Juan lo ve en la bandeja. */
export const CLAIM_SUBJECT = "[agente bandeja] procesando";
/** Marca de una fila que el agente dejó a medias (ya avisada) o en la que falló: no se reintenta. */
export const STALE_SUBJECT = "[agente bandeja] interrumpido: revisar a mano";
export const ERROR_SUBJECT = "[agente bandeja] error: revisar a mano";
export const STALE_CLAIM_MINUTES = 10;
/** Margen mínimo para empezar un email (lectura con IA) y para enviar. */
export const START_MIN_REMAINING_MS = 150_000;
export const SEND_MIN_REMAINING_MS = 60_000;

export function agenteBandejaMode(raw: string | null | undefined): AgenteBandejaMode {
  const v = String(raw || "").trim().toLowerCase();
  return v === "on" || v === "draft" || v === "fr" ? v : "off";
}

/** Buzones de la casa (tj.net, lavori): nunca son un cliente nuevo. */
export function isHouseAddress(email: string | null | undefined): boolean {
  return /@(?:[a-z0-9-]+\.)*(traduccionesjuradas\.net|lavori\.es|mitraductorjurado\.es|holabonjour\.es)$/i.test(String(email || "").trim());
}

/** Correo masivo o automático (boletines, facturas de proveedores, avisos): no es un lead. */
export function looksAutomated(o: { fromEmail: string; subject?: string | null; body?: string | null }): boolean {
  const from = String(o.fromEmail || "").toLowerCase();
  if (/^(news(letter)?|marketing|billing|invoices?|facturacion|facturas?|bounce|alerts?|support|soporte|notificaciones|avisos|info@mail|hello@mail)[@.+-]/.test(from)) return true;
  if (/(^|[._+-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|notifications?)([._+-]|@)/.test(from)) return true;
  const t = fold(`${o.subject || ""}\n${o.body || ""}`);
  return /\b(unsubscribe|darse de baja|darte de baja|cancelar (la )?suscripcion|se desinscrire|se desabonner|desabonnement|view (this email )?in (your )?browser)\b/.test(t);
}

/** Proveedor ofreciendo servicios (traductor, maquetador, SEO, agencia): no es un cliente. */
export function looksLikeVendorPitch(o: { subject?: string | null; body?: string | null }): boolean {
  const t = fold(`${o.subject || ""}\n${o.body || ""}`);
  return /\b(presentacion profesional|presentar(le|les)? (mi|mis|nuestro|nuestros) (trabajo|servicios|perfil|agencia)|ofrecer(le|les)? (mis|nuestros) servicios|ofrezco mis servicios|mis servicios (de|como)|soy (traductora?|interprete|maquetador|disenador|especialista)( freelance| autonom[oa])?|adjunto (mi|nuestro) (portfolio|portafolio)|colaborar con (ustedes|vosotros|su (agencia|empresa|equipo))|bolsa de traductores|offer (you )?my services|i am a (freelance )?(translator|interpreter)|freelance (translator|dtp|designer)|my (cv|resume|portfolio)|je (vous )?propose mes services|je suis traductrice?|kit (media|presse)|media ?kit|formats? publicitaires?|tarifs? publicitaires?|tarifas publicitarias|advertising rates|guest post|not on (the )?(first page|page (1|one))|first page (of|on) google|primera pagina de google|(changes|improvements) i would make to your (page|site|website)|cambios que (yo )?haria en su (web|pagina)|backlinks?|link building|posicionamiento seo para su web|desarrollo web para su)\b/.test(t);
}

/** Lo que escribió el remitente, sin la cita del hilo (nuestro propio email no cuenta como petición). */
export function ownText(body: string | null | undefined): string {
  const lines = String(body || "").split(/\r?\n/);
  const cut = lines.findIndex((l) =>
    /^\s*(>|-{2,}\s*(original|mensaje original|message d'origine)|(de|from|von|fra)\s*:|enviado el\s*:|sent\s*:)|(a écrit|escribió|wrote|skrev)\s*:?\s*$/i.test(l)
  );
  return (cut >= 0 ? lines.slice(0, cut) : lines).join("\n");
}

/** Remitente al que escribimos para presentarnos (lista de alianzas): email exacto o dominio propio. */
export function isAlianzaContact(email: string | null | undefined, emails: readonly string[], dominios: readonly string[]): boolean {
  const e = String(email || "").trim().toLowerCase();
  if (!e.includes("@")) return false;
  return emails.includes(e) || dominios.includes(e.split("@")[1]);
}

/** El remitente pide un precio en SU texto, o adjunta archivos y habla de traducirlos (la cita de nuestra presentación no cuenta). */
export function pideTraduccion(body: string | null | undefined, conAdjuntos: boolean): boolean {
  const t = fold(ownText(body));
  if (/\b(presupuesto|devis|quote|cuanto (cuesta|costaria|cobra|cobrais|cobran)|combien (coute|couterait|ca coute)|how much)\b/.test(t)) return true;
  return conAdjuntos && /\b(traduc(ir|cion|ciones|ida|idas)|traduire|traduction|traductions|translat(e|ion|ions))\b/.test(t);
}

/** Justificante de pago o factura de un proveedor (no un documento a traducir): se salta sin gastar IA. */
export function looksLikePaymentOrInvoice(o: { subject?: string | null; body?: string | null; proofJson?: unknown }): boolean {
  if ((o.proofJson as { read?: { esJustificante?: boolean } } | null)?.read?.esJustificante === true) return true;
  const subject = fold(String(o.subject || "")).replace(/^\s*((re|rv|fw|fwd|tr)\s*:\s*)+/, "");
  if (/^(factura|invoice|facture|recibo|receipt)\b.*\d/.test(subject)) return true;
  const t = fold(`${subject}\n${o.body || ""}`);
  return /\b(?:(justificante|comprobante) de (la )?(pago|transferencia|bizum)|te (envio|adjunto|mando) el (justificante|comprobante)|le (envio|adjunto) el (justificante|comprobante)|ya (he|hemos) (pagado|hecho la transferencia)|transferencia realizada|pago realizado|preuve de (paiement|virement)|justificatif de (paiement|virement)|avis de virement|proof of payment|payment receipt|payment confirmation)\b/.test(t);
}

export function replyLang(text: string | null | undefined): ReplyLang {
  const l = suggestClientLang({ text: text || "" })?.lang;
  return l === "fr" || l === "en" ? l : "es";
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const MONTHS =
  "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december";
const DEADLINE_PATTERNS: RegExp[] = [
  /\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/,
  new RegExp(`\\b\\d{1,2}(?:er|st|nd|rd|th)?\\s+(?:de\\s+)?(?:${MONTHS})\\b`),
  new RegExp(`\\b(?:${MONTHS})\\s+\\d{1,2}\\b`),
  /\b(urgente?s?|urgencia|cuanto antes|lo antes posible|manana|pasado manana|esta semana|semana que viene|proxima semana|fecha limite|antes del|para el (lunes|martes|miercoles|jueves|viernes|sabado|domingo)|cita)\b/,
  /\b(asap|as soon as possible|deadline|tomorrow|this week|next week|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday)|appointment)\b/,
  /\b(au plus vite|des que possible|demain|cette semaine|semaine prochaine|avant le|d'ici|date limite|rendez-vous)\b/,
];

/** ¿El cliente ya dijo para cuándo lo necesita? Heurística: fecha, urgencia o plazo explícito. */
export function mentionsDeadline(text: string | null | undefined): boolean {
  const t = fold(String(text || ""));
  return DEADLINE_PATTERNS.some((re) => re.test(t));
}

/** Nombre de pila para el saludo, o null si no parece un nombre. */
export function greetingName(fromName: string | null | undefined): string | null {
  const first = String(fromName || "").trim().split(/\s+/)[0] || "";
  if (!first || first.includes("@") || !/^[\p{L}][\p{L}'-]{1,30}$/u.test(first)) return null;
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

/* ───────────── Documentos leídos ───────────── */

export type Segment = {
  fileName: string;
  specificType: string;
  labelEs: string;
  labelFr: string | null;
  category: string;
  sourceLang: string;
  targetLang: string;
  pages: number;
  words: number;
  hasTables: boolean;
  hasApostille: boolean;
  apostilleSeparatePage: boolean;
  confidence: number;
  legible: boolean;
  risky: boolean;
  riskReasons: string[];
  /** Nombres del titular leídos (para detectar el mismo documento repetido). */
  names?: string[];
};

export function segmentFromAnalysis(a: DocumentAnalysisResult, fileName: string): Segment {
  return {
    fileName,
    specificType: String(a.document_type?.specific_type || "").toLowerCase(),
    labelEs: String(a.document_type?.specific_type_es || "").trim(),
    labelFr: a.document_type?.specific_type_fr ? String(a.document_type.specific_type_fr).trim() : null,
    category: String(a.document_type?.category || ""),
    sourceLang: String(a.language?.source || "").toLowerCase(),
    targetLang: String(a.language?.target || "").toLowerCase(),
    pages: Number(a.document_metrics?.pages) || 0,
    words: Number(a.document_metrics?.estimated_words) || 0,
    hasTables: !!a.document_metrics?.has_tables,
    hasApostille: !!a.requirements?.has_apostille,
    apostilleSeparatePage: a.requirements?.apostille_separate_page === true,
    confidence: Number(a.document_type?.confidence) || 0,
    legible: a.document_metrics?.is_legible !== false,
    risky: a.price_risk?.risky === true || (a.price_risk?.reasons?.length ?? 0) > 0,
    riskReasons: (a.price_risk?.reasons as string[] | undefined) || [],
    names: (a.extracted_data?.names || []).map((n) => fold(String(n)).trim()).filter(Boolean),
  };
}

/** Par «xx>yy» con español en un lado; null si falta un idioma o es cruzado. */
export function segmentPair(s: { sourceLang: string; targetLang: string }): string | null {
  const known = (c: string) => !!c && c !== "unknown";
  const src = s.sourceLang;
  const tgt = s.targetLang;
  if (!known(src)) return null;
  if (src === "es") return known(tgt) && tgt !== "es" ? `es>${tgt}` : null;
  if (known(tgt) && tgt !== "es") return null;
  return `${src}>es`;
}

export type SegmentCheck = { ok: true; pair: string; lane: "fr" | "tarifario" } | { ok: false; reason: string };

export function checkSegments(segs: Segment[], maxDocs = AUTOSEND_MAX_DOCS): SegmentCheck {
  if (segs.length === 0) return { ok: false, reason: "no se pudo leer ningún documento" };
  if (segs.length > maxDocs) return { ok: false, reason: `${segs.length} documentos (más de ${maxDocs}): precio a mano` };
  const pairs = new Set<string>();
  for (const s of segs) {
    const pair = segmentPair(s);
    if (!pair) return { ok: false, reason: `idiomas sin determinar o sin español (${s.fileName}: ${s.sourceLang || "?"}>${s.targetLang || "?"})` };
    if (s.risky) return { ok: false, reason: `riesgo de conteo/precio (${s.riskReasons.join(", ") || "detectado"}) en ${s.fileName}` };
    if (!s.legible) return { ok: false, reason: `documento poco legible (${s.fileName})` };
    if (s.confidence < MIN_TYPE_CONFIDENCE) return { ok: false, reason: `tipo de documento dudoso (${s.fileName}, confianza ${s.confidence})` };
    pairs.add(pair);
  }
  if (pairs.size > 1) return { ok: false, reason: `pares de idiomas mezclados (${[...pairs].join(", ")})` };
  const pair = [...pairs][0];
  return { ok: true, pair, lane: pair === "fr>es" || pair === "es>fr" ? "fr" : "tarifario" };
}

/**
 * ¿El mismo documento puede venir repartido o repetido? Varias fotos de un papel (p1.jpg +
 * p2.jpg) se cobrarían como dos documentos, y dos segmentos del mismo tipo y titular (o
 * del mismo archivo con el mismo tipo) pueden ser uno solo. En la duda, a mano.
 */
export function splitOrRepeated(files: { fileName: string; mimeType: string }[], segs: Segment[]): { kind: "images" | "repeated"; reason: string } | null {
  if (files.length > 1 && files.some((f) => f.mimeType.toLowerCase().startsWith("image/"))) {
    return { kind: "images", reason: `${files.length} archivos con alguna imagen: pueden ser páginas del mismo documento` };
  }
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i];
      const b = segs[j];
      if (a.specificType !== b.specificType) continue;
      const sameFile = a.fileName === b.fileName;
      const sameHolder = (a.names || []).some((n) => (b.names || []).includes(n));
      if (sameFile || sameHolder) return { kind: "repeated", reason: `dos documentos «${a.labelEs || a.specificType}» del mismo ${sameHolder ? "titular" : "archivo"}: puede ser uno repetido` };
    }
  }
  return null;
}

export function splitOrRepeatedReason(files: { fileName: string; mimeType: string }[], segs: Segment[]): string | null {
  return splitOrRepeated(files, segs)?.reason ?? null;
}

export const BANDEJA_LOTE_BORRADOR = "borrador: lote agrupado, revisar y enviar";
export const BANDEJA_LOTE_FOTOS = "borrador: lote con fotos, revisar";
export const BANDEJA_CONTRATO = "borrador: contrato, revisar";

/** Contrato FR→ES como documento suelto (Juan, 4-dic-2026): 1 pág. 30 €, 2 pág. 40 €; desde 3, motor por palabra. */
export const FR_CONTRACT_TYPE = "contract";
export const FR_CONTRACT_1P_EUR = FR_CONTRACT_1_PAGE_CENTS / 100;
export const FR_CONTRACT_2P_EUR = FR_CONTRACT_2_PAGES_CENTS / 100;

const hasContract = (segs: Segment[]) => segs.some((s) => s.specificType === FR_CONTRACT_TYPE);

export type BandejaLotePlan =
  | { kind: "manual"; reason: string }
  | { kind: "quote"; lane: "fr" | "tarifario"; groupRepeated: boolean; forceDraft: string | null };

/**
 * Agente de bandeja tras leer: precio automático o a mano. FR→ES cobra cada página aunque
 * solo cambie la fecha: los repetidos se agrupan. Lo que antes iba a mano (más de
 * AUTOSEND_MAX_DOCS archivos o documentos, o repetidos) sale siempre en borrador.
 */
export function planBandejaLote(o: { attachments: number; files: { fileName: string; mimeType: string }[]; segs: Segment[] }): BandejaLotePlan {
  const check = checkSegments(o.segs, MAX_DOCS);
  if (!check.ok) return { kind: "manual", reason: check.reason };
  const overOld = o.attachments > AUTOSEND_MAX_DOCS || o.segs.length > AUTOSEND_MAX_DOCS;
  if (check.pair !== "fr>es") {
    const r = splitOrRepeated(o.files, o.segs);
    if (r) return { kind: "manual", reason: r.reason };
    return { kind: "quote", lane: check.lane, groupRepeated: false, forceDraft: overOld ? BANDEJA_LOTE_BORRADOR : null };
  }
  const photos = splitOrRepeated(o.files, []) !== null;
  if (photos && hasContract(o.segs)) return { kind: "manual", reason: "contrato en fotos sueltas: pueden ser páginas del mismo contrato, precio a mano" };
  const repeated = splitOrRepeated([], o.segs) !== null;
  const forceDraft = hasContract(o.segs) ? BANDEJA_CONTRATO : photos ? BANDEJA_LOTE_FOTOS : repeated || overOld ? BANDEJA_LOTE_BORRADOR : null;
  return { kind: "quote", lane: check.lane, groupRepeated: photos || repeated, forceDraft };
}

export function withForcedDraft(
  action: { action: "send" } | { action: "draft"; reasons: string[] },
  forceDraft: string | null
): { action: "send" } | { action: "draft"; reasons: string[] } {
  if (!forceDraft) return action;
  return { action: "draft", reasons: [forceDraft, ...(action.action === "draft" ? action.reasons : [])] };
}

export type FrLine = { description: string; unitPrice: number; label: string; pages: number };
export type FrPricing = { ok: true; lines: FrLine[]; netEur: number; forceDraft: string | null } | { ok: false; reason: string };

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** FR→ES: precio por documento del motor de Juan. Solo hasta 2 páginas por documento (más = a mano). */
export function priceFrSegments(segs: Segment[]): FrPricing {
  const bankStatements = segs.filter((s) => s.specificType === "bank_statement").length;
  const lines: FrLine[] = [];
  const isPack = isPackSeg;
  const packSplit = frPayslipPackSplit(segs.filter(isPack).length);
  let packIdx = 0;
  for (const s of segs) {
    if (s.sourceLang !== "fr") return { ok: false, reason: `ES→FR (${s.fileName}): precio a mano` };
    const pages = billablePages(s.pages);
    if (s.specificType === FR_CONTRACT_TYPE) {
      if (segs.some((o) => o !== s && o.fileName === s.fileName)) return { ok: false, reason: `${s.fileName}: contrato mezclado con otros documentos en el mismo archivo, precio a mano` };
      let unitPrice: number;
      if (pages <= FR_DOC_MAX_PAGES) {
        unitPrice = (pages === 1 ? FR_CONTRACT_1P_EUR : FR_CONTRACT_2P_EUR) + (s.hasApostille ? APOSTILLE_EXTRA_EUR : 0);
      } else {
        if (!(s.words > 0)) return { ok: false, reason: `${s.fileName}: contrato de ${pages} páginas sin conteo de palabras, precio a mano` };
        unitPrice = Math.round(computeBase({ specificType: FR_CONTRACT_TYPE, foreignLang: "fr", words: s.words, pages, inbound: true, hasApostille: s.hasApostille, category: s.category }).basePrice * 100) / 100;
      }
      const label = cap(s.labelEs || "contrato");
      lines.push({ label, pages, unitPrice, description: `${label} (francés→español, ${pages} pág${pages === 1 ? "" : "s"}.${s.hasApostille ? ", con apostilla" : ""})` });
      continue;
    }
    if (pages > FR_DOC_MAX_PAGES) return { ok: false, reason: `${s.fileName}: ${pages} páginas, desde ${FR_DOC_MAX_PAGES + 1} el precio es a mano` };
    const p = computePagePricing({
      specificType: s.specificType,
      foreignLang: "fr",
      inbound: true,
      pages: s.pages,
      hasTables: s.hasTables,
      hasApostille: s.hasApostille,
      apostilleSeparatePage: s.apostilleSeparatePage,
      bankStatementsInQuote: bankStatements,
      words: s.words,
      category: s.category,
    });
    if (p && isPack(s) && packSplit.length >= 2) p.priceEur = packSplit[packIdx] / 100;
    if (isPack(s)) packIdx++;
    if (!p) return { ok: false, reason: `${s.fileName}: tipo «${s.labelEs || s.specificType}» sin tarifa por documento` };
    const label = cap(s.labelEs || s.specificType.replace(/_/g, " "));
    lines.push({
      label,
      pages: p.pages,
      unitPrice: p.priceEur,
      description: `${label} (francés→español, ${p.pages} pág${p.pages === 1 ? "" : "s"}.${p.apostille ? ", con apostilla" : ""})`,
    });
  }
  const netEur = Math.round(lines.reduce((a, l) => a + l.unitPrice * 100, 0)) / 100;
  return { ok: true, lines, netEur, forceDraft: hasContract(segs) ? BANDEJA_CONTRATO : null };
}

export type FrQuoteLine = { description: string; quantity: number; unitPrice: number; first: number; label: string; labelFr: string | null; pages: number };

const isPackSeg = (s: Segment) => s.sourceLang === "fr" && isFrPackPayslip({ docType: s.specificType, pages: s.pages, apostille: s.hasApostille });

/** Mismo tipo y mismo precio por página → una línea con cantidad = páginas. El neto no cambia. */
export function groupFrLines(lines: FrLine[], segs: Segment[]): FrQuoteLine[] {
  const groups = new Map<string, number[]>();
  const packIdx = lines.map((_, i) => i).filter((i) => isPackSeg(segs[i]) && lines[i].pages === 1);
  const packed = packIdx.length >= 3;
  lines.forEach((l, i) => {
    if (packed && packIdx.includes(i)) {
      groups.set("payslip-pack", [...(groups.get("payslip-pack") || []), i]);
      return;
    }
    const cents = Math.round(l.unitPrice * 100);
    const exact = cents % l.pages === 0 && segs[i].specificType !== FR_CONTRACT_TYPE;
    const key = exact ? `${segs[i].specificType}|${segs[i].hasApostille}|${cents / l.pages}` : `solo:${i}`;
    groups.set(key, [...(groups.get(key) || []), i]);
  });
  return [...groups.values()].map((idx) => {
    const i = idx[0];
    const l = lines[i];
    if (packed && idx.every((x) => packIdx.includes(x))) {
      const n = idx.length;
      const cents = idx.reduce((a, x) => a + Math.round(lines[x].unitPrice * 100), 0);
      return {
        description: `Traducción jurada francés→español: nóminas (${n} documentos, paquete de hasta ${FR_PAYSLIP_PACK_SIZE} por ${FR_PAYSLIP_PACK_CENTS / 100} €) — ${n} págs.`,
        quantity: 1,
        unitPrice: cents / 100,
        first: i,
        label: `Nómina (×${n})`,
        labelFr: segs[i].labelFr ? `Bulletin de salaire (×${n})` : null,
        pages: n,
      };
    }
    if (idx.length === 1) return { description: l.description, quantity: 1, unitPrice: l.unitPrice, first: i, label: l.label, labelFr: segs[i].labelFr, pages: l.pages };
    const n = idx.length;
    const pages = idx.reduce((a, x) => a + lines[x].pages, 0);
    return {
      description: `Traducción jurada francés→español: ${l.label} (${n} documentos${segs[i].hasApostille ? ", con apostilla" : ""}) — ${pages} págs.`,
      quantity: pages,
      unitPrice: Math.round(l.unitPrice * 100) / l.pages / 100,
      first: i,
      label: `${l.label} (×${n})`,
      labelFr: segs[i].labelFr ? `${segs[i].labelFr} (×${n})` : null,
      pages,
    };
  });
}

/* ───────────── Envío o borrador ───────────── */

export type SendDecisionLike = { action: "send" } | { action: "skip"; reason: string } | { action: "alert"; reasons: string[] };

export const TARIFARIO_AUTOSEND_OFF = "autoenvío del tarifario apagado";
export const BANDEJA_SOLO_FR = "modo solo francés (AGENTE_BANDEJA=fr)";

/** «send» solo en modo on y con la decisión en verde; fuera de FR, además, LEARNED_RATES_AUTOSEND=on (doble llave). */
export type BandejaWhatsappMode = "off" | "draft";

/** BANDEJA_WHATSAPP: off (por defecto) | draft. Interruptor propio, independiente de AGENTE_BANDEJA. */
export function bandejaWhatsappMode(raw: string | null | undefined): BandejaWhatsappMode {
  return String(raw || "").trim().toLowerCase() === "draft" ? "draft" : "off";
}

export const WHATSAPP_SIEMPRE_BORRADOR = "WhatsApp: siempre borrador (nada sale solo)";

export function bandejaAction(
  mode: AgenteBandejaMode,
  decision: SendDecisionLike,
  lane: { fr: boolean; learnedAutosend: boolean; channel?: "EMAIL" | "WHATSAPP" } = { fr: true, learnedAutosend: false }
): { action: "send" } | { action: "draft"; reasons: string[] } {
  // Orden de Juan (16-nov-2026): por WhatsApp el agente nunca envía ni responde; solo prepara borrador.
  if (lane.channel === "WHATSAPP") return { action: "draft", reasons: [WHATSAPP_SIEMPRE_BORRADOR] };
  if (mode === "on" && decision.action === "send") return lane.fr || lane.learnedAutosend ? { action: "send" } : { action: "draft", reasons: [TARIFARIO_AUTOSEND_OFF] };
  // Modo «fr» (Juan, 16-nov-2026): sale solo el francés; el resto, borrador.
  if (mode === "fr" && decision.action === "send") return lane.fr ? { action: "send" } : { action: "draft", reasons: [BANDEJA_SOLO_FR] };
  if (decision.action === "alert") return { action: "draft", reasons: decision.reasons };
  if (decision.action === "skip") return { action: "draft", reasons: [decision.reason] };
  return { action: "draft", reasons: [mode === "draft" ? "modo borrador (AGENTE_BANDEJA=draft)" : "agente apagado"] };
}

/** AGENTE_BANDEJA_FR_AUTO: on (por defecto) | off (el presupuesto del caso FR vuelve a ser siempre borrador). */
export function bandejaFrAutoMode(raw: string | null | undefined): "on" | "off" {
  return String(raw || "").trim().toLowerCase() === "off" ? "off" : "on";
}

export const SIN_TIEMPO_ENVIO = "sin tiempo para enviar en esta pasada";

export type CasoFrAutoInput = {
  frAuto: "on" | "off";
  mode: AgenteBandejaMode;
  channel: "EMAIL" | "WHATSAPP";
  /** Email de cliente real (ni marcador de WhatsApp ni de prueba). */
  realEmail: boolean;
  /** Documentos incluidos que la lectura leyó. */
  documentos: number;
  pares: { par: string; estado: string; porVerificar?: number; paginas?: number[] }[];
  /** Motivos de revisión de la lectura (frAutoReviewReasons). */
  review: string[];
  /** evaluateDraftAutoSend (margen, duplicados, tope) recién hecho. */
  decision: SendDecisionLike | null;
  cap: string | null;
  timeLeftOk: boolean;
};

/** Presupuesto del caso por email (orden de Juan, 10-dic-2026): sale solo el FR>ES de 1-2 hojas con todo en verde; el resto, borrador. */
export function casoFrAutoDecision(o: CasoFrAutoInput): { action: "send" } | { action: "draft"; reasons: string[] } {
  const draft = (...reasons: string[]) => ({ action: "draft" as const, reasons });
  if (o.frAuto === "off") return draft("AGENTE_BANDEJA_FR_AUTO=off");
  if (o.channel === "WHATSAPP") return draft(WHATSAPP_SIEMPRE_BORRADOR);
  if (o.pares.length !== 1 || o.pares[0].par !== "FR>ES") return draft(`no es solo FR>ES (${o.pares.map((p) => p.par).join(", ") || "sin pares"})`);
  const par = o.pares[0];
  if (par.estado !== "borrador") return draft(`FR>ES sin borrador (${par.estado})`);
  if (!o.realEmail) return draft("sin email de cliente real");
  if (o.documentos < 1) return draft("sin documento leído");
  if ((par.porVerificar ?? 0) > 0) return draft(`${par.porVerificar} línea(s) por verificar`);
  const lote = frLoteReason(par.paginas ?? []);
  if (lote) return draft(lote);
  if (o.review.length) return draft(...o.review);
  if (!o.decision) return draft("presupuesto sin evaluar");
  const action = bandejaAction(o.mode, o.decision, { fr: true, learnedAutosend: false, channel: o.channel });
  if (action.action !== "send") return action;
  if (o.cap) return draft(o.cap);
  if (!o.timeLeftOk) return draft(SIN_TIEMPO_ENVIO);
  return { action: "send" };
}

/** Adjuntos que no se pudieron leer (ZIP, formatos raros, >20 MB): presupuestar solo el resto se queda corto. */
export function unreadAttachmentsReason(skipped: string[]): string | null {
  return skipped.length ? `adjuntos sin leer (${skipped.join(", ")}): presupuestar solo el resto se queda corto` : null;
}

/** Últimos 9 dígitos: clave de comparación de teléfonos (+34 600… = 600…). */
export function phoneKey(phone: string | null | undefined): string {
  const d = String(phone || "").replace(/\D/g, "");
  return d.length > 9 ? d.slice(-9) : d;
}

/** Teléfono de la casa, de un colaborador o del staff: nunca es un cliente nuevo. */
export function isKnownPhone(phone: string | null | undefined, known: Set<string>): boolean {
  const k = phoneKey(phone);
  return k.length >= 7 && known.has(k);
}

/** Texto corto para pegar en WhatsApp: pide la fecha límite (precio y plazo son lo que decide). */
export function buildWhatsAppAsk(o: { lang: ReplyLang; name: string | null }): string {
  const n = o.name ? ` ${o.name}` : "";
  if (o.lang === "fr") return `Bonjour${n}, merci pour votre document. Pour quelle date avez-vous besoin de la traduction assermentée ? Je vous envoie le devis tout de suite.`;
  if (o.lang === "en") return `Hello${n}, thank you for your document. By what date do you need the sworn translation? I'll send you the quote right away.`;
  return `Hola${n}, gracias por el documento. ¿Para qué fecha necesita la traducción jurada? Le paso el presupuesto enseguida.`;
}

/* ───────────── Textos ───────────── */

function eur(n: number, lang: ReplyLang): string {
  const v = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return lang === "en" ? `€${v}` : `${v.replace(".", ",")} €`;
}

const DAY_FR: Record<string, string> = { lunes: "lundi", martes: "mardi", "miércoles": "mercredi", jueves: "jeudi", viernes: "vendredi" };
const DAY_EN: Record<string, string> = { lunes: "Monday", martes: "Tuesday", "miércoles": "Wednesday", jueves: "Thursday", viernes: "Friday" };

/** «3-4 días hábiles», «1 día hábil desde el pago», «3-4 horas desde el pago», «el lunes antes de las 13:00» → idioma de la respuesta. */
export function localizeTerm(term: string, lang: ReplyLang): string {
  if (lang === "es") return term;
  const t = term.trim();
  const hoy = /^si lo confirmas hoy, /.test(t);
  const prefix = hoy ? (lang === "fr" ? "si vous confirmez aujourd'hui, " : "if you confirm today, ") : "";
  const rest = t.replace(/^si lo confirmas hoy, /, "");
  const before13 = rest.match(/^(mañana|el (lunes|martes|miércoles|jueves|viernes)) antes de las 13:00$/);
  if (before13) {
    const day = before13[2] ?? null;
    if (lang === "fr") return `${prefix}${day ? DAY_FR[day] : "demain"} avant 13 h`;
    return `${prefix}${day ? `on ${DAY_EN[day]}` : "tomorrow"} before 1:00 pm (Spain time)`;
  }
  if (hoy && rest === "3-4 horas desde el pago") return `${prefix}${lang === "fr" ? "3-4 heures à compter du paiement" : "3-4 hours from payment"}`;
  if (lang === "fr") {
    return t
      .replace(/días hábiles/g, "jours ouvrables")
      .replace(/día hábil/g, "jour ouvrable")
      .replace(/desde el pago/g, "à compter du paiement");
  }
  return t
    .replace(/(\d+)\s*día hábil/g, (_m, n) => `${n} business day`)
    .replace(/días hábiles/g, "business days")
    .replace(/desde el pago/g, "from payment");
}

export function buildNoDocDraft(o: { lang: ReplyLang; name: string | null }): string {
  if (o.lang === "fr") {
    return `Bonjour${o.name ? ` ${o.name}` : ""},

Merci pour votre message. Pour vous donner un prix ferme, nous avons besoin de voir le document : pouvez-vous nous envoyer le PDF (ou une photo lisible de toutes les pages) en réponse à ce courriel ?

Indiquez-nous aussi pour quelle date vous en avez besoin.

Bien cordialement,`;
  }
  if (o.lang === "en") {
    return `Hello${o.name ? ` ${o.name}` : ""},

Thank you for your message. To give you a firm price we need to see the document: could you send us the PDF (or a legible photo of every page) by replying to this email?

Please also let us know the date you need it by.

Kind regards,`;
  }
  return `Hola${o.name ? ` ${o.name}` : ""}:

Gracias por escribirnos. Para darle un precio cerrado necesitamos ver el documento: ¿puede enviarnos el PDF (o una foto legible de todas las páginas) respondiendo a este correo?

Díganos también para qué fecha lo necesita.

Un saludo,`;
}

const HOW_KNOWN: Record<ReplyLang, string> = {
  es: "Por cierto, ¿cómo nos ha conocido? (Google, ChatGPT, recomendación…). Nos ayuda mucho saberlo.",
  fr: "Au fait, comment nous avez-vous connus ? (Google, ChatGPT, recommandation…). Cela nous aide beaucoup de le savoir.",
  en: "By the way, how did you hear about us? (Google, ChatGPT, a recommendation…) It really helps us to know.",
};

/** Acuse para Juan cuando no hay precio automático: lo revisa, pone precio y responde. */
export function buildHoldingDraft(o: { lang: ReplyLang; name: string | null; askDeadline: boolean }): string {
  if (o.lang === "fr") {
    return `Bonjour${o.name ? ` ${o.name}` : ""},

Merci pour votre message et pour le document. Nous l'examinons et vous envoyons le devis très rapidement.${o.askDeadline ? "\n\nPour quelle date en avez-vous besoin ?" : ""}

${HOW_KNOWN.fr}

Bien cordialement,`;
  }
  if (o.lang === "en") {
    return `Hello${o.name ? ` ${o.name}` : ""},

Thank you for your message and the document. We are reviewing it and will send you the quote shortly.${o.askDeadline ? "\n\nBy what date do you need it?" : ""}

${HOW_KNOWN.en}

Kind regards,`;
  }
  return `Hola${o.name ? ` ${o.name}` : ""}:

Gracias por escribirnos y por el documento. Lo estamos revisando y le enviamos el presupuesto enseguida.${o.askDeadline ? "\n\n¿Para qué fecha lo necesita?" : ""}

${HOW_KNOWN.es}

Un saludo,`;
}

/** Acuse con la solicitud de precio YA creada en lavori: el jurado tiene los documentos. Sin plazo prometido. */
export function buildPriceAskedDraft(o: { lang: ReplyLang; name: string | null; askDeadline: boolean }): string {
  if (o.lang === "fr") {
    return `Bonjour${o.name ? ` ${o.name}` : ""},

Merci pour votre message et pour les documents. Nous les avons déjà transmis à notre traducteur assermenté, qui prépare son prix : nous vous envoyons le devis dès que nous l'avons.${o.askDeadline ? "\n\nPour quelle date en avez-vous besoin ?" : ""}

${HOW_KNOWN.fr}

Bien cordialement,`;
  }
  if (o.lang === "en") {
    return `Hello${o.name ? ` ${o.name}` : ""},

Thank you for your message and the documents. We have already passed them to our sworn translator, who is preparing the price: we will send you the quote as soon as we have it.${o.askDeadline ? "\n\nBy what date do you need it?" : ""}

${HOW_KNOWN.en}

Kind regards,`;
  }
  return `Hola${o.name ? ` ${o.name}` : ""}:

Gracias por escribirnos y por los documentos. Ya los tiene nuestro traductor jurado, que está preparando el precio: le enviamos el presupuesto en cuanto lo tengamos.${o.askDeadline ? "\n\n¿Para qué fecha lo necesita?" : ""}

${HOW_KNOWN.es}

Un saludo,`;
}

/** Sin presupuesto ni solicitud a lavori: nada que acusar al cliente. Nota interna para Juan, no una respuesta. */
export function buildSinAcuseNote(motivo: string): string {
  return `[NOTA INTERNA — NO ENVIAR] Sin presupuesto y SIN solicitud de precio a lavori (${motivo}). El cliente no tiene acuse: pon precio o pide precio a mano y respóndele tú.`;
}

export type QuoteReplyInput = {
  lang: ReplyLang;
  name: string | null;
  /** pages null = la etiqueta ya lo dice (línea del presupuesto). */
  items: { label: string; labelFr?: string | null; pages: number | null }[];
  netEur: number;
  totalEur: number;
  deliveryTerm: string;
  isFr: boolean;
  payUrl: string;
  askDeadline: boolean;
  askHowKnown?: boolean;
  /** PDF no adjuntado (no se pudo bajar): se da el enlace en su lugar. */
  pdfLink?: string | null;
  /** Borrador de un presupuesto aún en DRAFT: nota interna arriba, sin enlace /q ni «le adjunto». */
  draftOf?: { quoteNumber: string } | null;
};

export function buildQuoteReply(o: QuoteReplyInput): string {
  const L = o.lang;
  const pagesTxt = (n: number) => (L === "en" ? `${n} page${n === 1 ? "" : "s"}` : `${n} ${L === "fr" ? "page" : "página"}${n === 1 ? "" : "s"}`);
  const items = o.items.map((i) => `- ${L === "fr" && i.labelFr ? i.labelFr : i.label}${i.pages ? ` (${pagesTxt(i.pages)})` : ""}`).join("\n");
  const draft = o.draftOf;
  const pay = draft ? `[ENLACE DE PAGO: sale al sellar el presupuesto ${draft.quoteNumber}]` : o.payUrl;
  const pdfLine = (attached: string, link: string) => (draft ? "" : `\n${o.pdfLink ? `${link}${o.pdfLink}` : attached}`);
  const note = draft
    ? `[NOTA INTERNA — bórrala antes de enviar. Antes de enviar: pulsa Enviar en el presupuesto ${draft.quoteNumber} (con email desactivado) o pídeme que lo selle; luego pega aquí el enlace de pago y adjunta el PDF.]\n\n`
    : "";
  const term = localizeTerm(o.deliveryTerm, L);
  const price = L === "fr"
    ? `${eur(o.netEur, L)} HT + TVA = ${eur(o.totalEur, L)}`
    : L === "en"
      ? `${eur(o.netEur, L)} + VAT = ${eur(o.totalEur, L)}`
      : `${eur(o.netEur, L)} + IVA = ${eur(o.totalEur, L)}`;
  const translator = o.isFr
    ? {
        es: `${FR_TRANSLATOR.name}, traductor-intérprete jurado nombrado por el MAEC (n.º ${FR_TRANSLATOR.maec}).`,
        fr: `${FR_TRANSLATOR.name}, traducteur-interprète assermenté nommé par le ministère espagnol des Affaires étrangères (MAEC, n° ${FR_TRANSLATOR.maec}).`,
        en: `${FR_TRANSLATOR.name}, sworn translator-interpreter appointed by the Spanish Ministry of Foreign Affairs (MAEC no. ${FR_TRANSLATOR.maec}).`,
      }[L]
    : {
        es: "un traductor jurado nombrado por el MAEC.",
        fr: "un traducteur assermenté nommé par le ministère espagnol des Affaires étrangères (MAEC).",
        en: "a sworn translator appointed by the Spanish Ministry of Foreign Affairs (MAEC).",
      }[L];
  const signature = o.isFr ? `${FR_TRANSLATOR.name} · traductor jurado n.º ${FR_TRANSLATOR.maec} · traduccionesjuradas.net` : "TraduccionesJuradas.net";

  if (L === "fr") {
    return `${note}Bonjour${o.name ? ` ${o.name}` : ""},

Merci pour votre message. Voici notre devis pour la traduction assermentée de :
${items}

Prix : ${price}
Délai : ${term}
Livraison : PDF avec signature électronique qualifiée.
Traducteur : ${translator}

Pour confirmer, il suffit de payer ici : ${pay}${pdfLine("Vous trouverez le devis en PDF en pièce jointe.", "Le devis en PDF : ")}${o.askDeadline ? "\n\nPour quelle date en avez-vous besoin ?" : ""}${o.askHowKnown ? "\n\n" + HOW_KNOWN.fr : ""}

Bien cordialement,
${signature}`;
  }
  if (L === "en") {
    return `${note}Hello${o.name ? ` ${o.name}` : ""},

Thank you for your message. Here is our quote for the sworn translation of:
${items}

Price: ${price}
Turnaround: ${term}
Delivery: PDF with a qualified electronic signature.
Translator: ${translator}

To go ahead, simply pay here: ${pay}${pdfLine("The quote is attached as a PDF.", "The quote as a PDF: ")}${o.askDeadline ? "\n\nBy what date do you need it?" : ""}${o.askHowKnown ? "\n\n" + HOW_KNOWN.en : ""}

Kind regards,
${signature}`;
  }
  return `${note}Hola${o.name ? ` ${o.name}` : ""}:

Gracias por escribirnos. Le paso el presupuesto de la traducción jurada de:
${items}

Precio: ${price}
Plazo: ${term}
Entrega: PDF con firma electrónica cualificada.
Traductor: ${translator}

Para confirmarlo basta con pagar aquí: ${pay}${pdfLine("Le adjunto el presupuesto en PDF.", "El presupuesto en PDF: ")}${o.askDeadline ? "\n\n¿Para qué fecha lo necesita?" : ""}${o.askHowKnown ? "\n\n" + HOW_KNOWN.es : ""}

Un saludo,
${signature}`;
}
