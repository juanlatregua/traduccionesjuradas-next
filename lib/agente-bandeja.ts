// lib/agente-bandeja.ts — AGENTE DE BANDEJA: emails NUEVOS de hola@ (InboundEmail) →
// lee los adjuntos, pone precio SOLO desde tarifa aprobada (FR: motor por documento de
// Juan; resto: tarifario aprendido) y responde en el MISMO hilo con el enlace de pago y
// el PDF del presupuesto. Todo lo demás: borrador en /zona-traductor/bandeja + SMS al staff.
// Interruptor AGENTE_BANDEJA: off (por defecto) | draft (nada sale al cliente) | on.
// Decisiones puras en lib/agente-bandeja-math.ts.

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { buildExpedientesDe, hermanosDeRafaga, isIgnoredSender, matchClientContext } from "@/lib/inbox";
import { rafagaAbierta, whatsappsVacios } from "@/lib/inbox-attachments";
import { analyzeExpedienteDocument } from "@/lib/expediente-analyze";
import { autoQuoteFromPuertaSession, isLearnedAutosendOn } from "@/lib/learned-rates";
import { quoteFr, evaluateCapped, frAutoCap } from "@/lib/quote-fr";
import { WHATSAPP_E164 } from "@/lib/contact";
import { replyToInboxMessage } from "@/lib/azure-mail-read";
import { renderClientMessageHtml } from "@/lib/email";
import { fetchFileAsAttachment } from "@/lib/delivery-attachments";
import { sendStaffAlertSMS } from "@/lib/sms";
import {
  agenteBandejaMode,
  bandejaWhatsappMode,
  bandejaAction,
  bandejaFrAutoMode,
  casoFrAutoDecision,
  buildHoldingDraft,
  buildNoDocDraft,
  buildPriceAskedDraft,
  buildSinAcuseNote,
  buildWhatsAppAsk,
  isKnownPhone,
  phoneKey,
  buildQuoteReply,
  greetingName,
  isHouseAddress,
  looksAutomated,
  looksLikePaymentOrInvoice,
  looksLikeVendorPitch,
  isAlianzaContact,
  pideTraduccion,
  mentionsDeadline,
  planBandejaLote,
  replyLang,
  segmentFromAnalysis,
  CANDIDATE_WINDOW_HOURS,
  CLAIM_SUBJECT,
  ERROR_SUBJECT,
  STALE_SUBJECT,
  STALE_CLAIM_MINUTES,
  START_MIN_REMAINING_MS,
  SEND_MIN_REMAINING_MS,
  FR_DELIVERY_TERM,
  MAX_DOCS,
  MAX_EMAILS_PER_RUN,
  withForcedDraft,
  SIN_TIEMPO_ENVIO,
  type AgenteBandejaMode,
  type QuoteReplyInput,
  type Segment,
  unreadAttachmentsReason,
} from "@/lib/agente-bandeja-math";
import { cargarNoClientes, esNoCliente } from "@/lib/no-cliente";
import { ALIANZAS_DOMINIOS, ALIANZAS_EMAILS } from "./alianzas-contactos.ts";
import { abs, hrefBandeja, hrefMontarDeBandeja, hrefPresupuesto } from "./staff-links.ts";
import { readBlob } from "./blob-store.ts";
import { quoteFileLink } from "@/lib/file-links";
import { acuseSinPrecio, bandejaLecturaModo, carrilSinTarifa, conSombra, leerCaso, presupuestarCaso, SIEMPRE_BORRADOR, type ParResultado, type PedidoResultado, type PresupuestarInput } from "@/lib/caso/presupuestar.ts";
import { alarmaStaff, pedirPrecioSinTarifa, presupuestarDeps, rastroSombra } from "@/lib/caso/presupuestar-server.ts";
import { leadFromPuertaSession } from "@/lib/lavori-lead";
import { filesOfSource } from "@/lib/lectura-constructor/server.ts";
import { fichaPresupuestoOn, lecturaConstructorOn } from "@/lib/lectura-constructor/flag.ts";
import { READ_DEADLINE_MS } from "@/lib/lectura-constructor/run.ts";
import { frAutoReviewReasons } from "@/lib/entrada/fr-auto.ts";
import { isRealClientEmail } from "@/lib/puerta-fr-math";

const SITE = "https://www.traduccionesjuradas.net";
const ACTOR = "system:agente-bandeja";

type Inbound = NonNullable<Awaited<ReturnType<typeof prisma.inboundEmail.findUnique>>>;

export type BandejaOutcome = { id: string; from: string; result: "sent" | "drafted" | "skipped" | "error"; detail: string };

const short = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function sms(text: string, context: string, max = 300) {
  return sendStaffAlertSMS(short(text, max), context).catch((e) => console.error("[agente-bandeja] SMS staff falló", e));
}

async function saveDraft(row: Inbound, subject: string, body: string, quoteId?: string | null) {
  await prisma.inboundEmail.update({
    where: { id: row.id },
    data: { status: "DRAFTED", draftSubject: subject, draftBody: body, draftedAt: new Date(), ...(quoteId ? { quoteId } : {}) },
  });
}

/** Filas que una pasada dejó a medias (más de 10 min con la marca): un SMS por fila y quedan para Juan. */
async function flagStaleClaims() {
  const stale = await prisma.inboundEmail.findMany({
    where: { status: "DRAFTED", draftSubject: CLAIM_SUBJECT, draftedAt: { lt: new Date(Date.now() - STALE_CLAIM_MINUTES * 60_000) } },
    select: { id: true, fromEmail: true, quoteId: true },
    orderBy: [{ quoteId: { sort: "asc", nulls: "last" } }, { receivedAt: "asc" }],
    take: 60,
  });
  // Una ráfaga de WhatsApp interrumpida son N filas del mismo remitente: un solo SMS.
  const avisados = new Set<string>();
  for (const r of stale) {
    const marked = await prisma.inboundEmail.updateMany({ where: { id: r.id, draftSubject: CLAIM_SUBJECT }, data: { draftSubject: STALE_SUBJECT } });
    if (marked.count === 0 || avisados.has(r.fromEmail)) continue;
    avisados.add(r.fromEmail);
    await sms(
      `Agente bandeja: el email de ${r.fromEmail} quedó a medias${r.quoteId ? " (con presupuesto en borrador)" : ""}. Revísalo a mano en ${abs(hrefBandeja(), SITE)}`,
      `agente_bandeja_interrumpido ${r.id}`
    );
  }
  return stale.length;
}

/** `deadlineAt`: hora límite de la ejecución (inicio del cron + maxDuration). */
export async function runAgenteBandeja(opts: { deadlineAt: number }): Promise<{ mode: AgenteBandejaMode; stale: number; outcomes: BandejaOutcome[] }> {
  const mode = agenteBandejaMode(process.env.AGENTE_BANDEJA);
  if (mode === "off") return { mode, stale: 0, outcomes: [] };
  const stale = await flagStaleClaims();
  const waOn = bandejaWhatsappMode(process.env.BANDEJA_WHATSAPP) === "draft";
  const now = Date.now();
  const rows = await prisma.inboundEmail.findMany({
    where: {
      status: "NEW",
      channel: { in: waOn ? ["EMAIL", "WHATSAPP"] : ["EMAIL"] },
      receivedAt: { gte: new Date(now - CANDIDATE_WINDOW_HOURS * 3_600_000) },
      quoteId: null,
      orderReference: null,
      NOT: { graphId: { startsWith: "manual:" } },
    },
    orderBy: { receivedAt: "asc" },
    take: 30,
  });
  const noClientes = await cargarNoClientes();
  const colabRows = await prisma.collaborator.findMany({ select: { email: true, phone: true } });
  const collaborators = new Set(colabRows.map((c) => String(c.email || "").trim().toLowerCase()).filter(Boolean));
  // WhatsApp: casa, staff y colaboradores se filtran por teléfono (el email es un marcador).
  const knownPhones = new Set(
    [WHATSAPP_E164, process.env.STAFF_PHONE, process.env.TWILIO_WHATSAPP_FROM, ...colabRows.map((c) => c.phone)].map((p) => phoneKey(p)).filter((k) => k.length >= 7)
  );
  const candidates = rows
    .filter(
      (r) =>
        !isIgnoredSender(r.fromEmail) &&
        !isHouseAddress(r.fromEmail) &&
        !collaborators.has(r.fromEmail.trim().toLowerCase()) &&
        !(r.channel === "WHATSAPP" && isKnownPhone(r.fromPhone, knownPhones)) &&
        !looksAutomated({ fromEmail: r.fromEmail, subject: r.subject, body: r.bodyText || r.bodyPreview }) &&
        !looksLikePaymentOrInvoice({ subject: r.subject, body: r.bodyText || r.bodyPreview, proofJson: r.proofJson }) &&
        !looksLikeVendorPitch({ subject: r.subject, body: r.bodyText || r.bodyPreview }) &&
        !esNoCliente(noClientes, { email: r.fromEmail, phone: r.fromPhone, casoId: r.casoId }) &&
        // Respuesta a nuestra presentación (alianzas): solo entra si en su texto pide una traducción.
        !(isAlianzaContact(r.fromEmail, ALIANZAS_EMAILS, ALIANZAS_DOMINIOS) && !pideTraduccion(r.bodyText || r.bodyPreview, Array.isArray(r.mediaJson) && r.mediaJson.length > 0))
    )
    .slice(0, MAX_EMAILS_PER_RUN);

  const outcomes: BandejaOutcome[] = [];
  for (const row of candidates) {
    if (opts.deadlineAt - Date.now() < START_MIN_REMAINING_MS) break;
    try {
      outcomes.push(await processInbound(row, mode, opts.deadlineAt));
      await cerrarRafaga(row);
    } catch (err) {
      const msg = String((err as Error)?.message || err);
      console.error("[agente-bandeja]", row.id, msg);
      // Se marca (tomada o no) para no reintentar ni repetir el SMS cada 15 minutos.
      const body = `El agente de bandeja falló con este email (${short(msg, 300)}). Respóndelo a mano.`;
      await prisma.inboundEmail
        .updateMany({
          where: { id: row.id, OR: [{ status: "NEW" }, { draftSubject: CLAIM_SUBJECT }] },
          data: { status: "DRAFTED", draftSubject: ERROR_SUBJECT, draftBody: body, draftedAt: new Date() },
        })
        .catch(() => {});
      await sms(`Agente bandeja: error con el email de ${row.fromEmail} (${short(msg, 100)}). Revisar en ${abs(hrefBandeja(), SITE)}`, `agente_bandeja_error ${row.id}`);
      await cerrarRafaga(row).catch(() => {});
      outcomes.push({ id: row.id, from: row.fromEmail, result: "error", detail: short(msg, 200) });
    }
  }
  return { mode, stale, outcomes };
}

/** Los mensajes de la ráfaga que tomó `row` quedan como él: mismo estado y presupuesto, con una nota que remite a su borrador. */
async function cerrarRafaga(row: Inbound) {
  if (row.channel !== "WHATSAPP" || !row.fromPhone) return;
  const cabeza = await prisma.inboundEmail.findUnique({ where: { id: row.id }, select: { status: true, draftSubject: true, quoteId: true } });
  if (!cabeza || cabeza.status !== "DRAFTED" || cabeza.draftSubject === CLAIM_SUBJECT) return;
  const hora = row.receivedAt.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
  await prisma.inboundEmail.updateMany({
    where: { id: { not: row.id }, channel: "WHATSAPP", fromPhone: row.fromPhone, status: "DRAFTED", draftSubject: CLAIM_SUBJECT },
    data: {
      draftSubject: cabeza.draftSubject,
      draftBody: `[NOTA INTERNA — NO ENVIAR] Va junto con el WhatsApp de las ${hora} del mismo cliente: el borrador y el presupuesto están en ese mensaje.`,
      ...(cabeza.quoteId ? { quoteId: cabeza.quoteId } : {}),
    },
  });
}

/** Quita del expediente los archivos repetidos (mismo contenido, sha256) y sella fileHash. */
async function dedupeByHash(docs: { id: string; fileName: string; fileUrl: string; mimeType: string; fileHash: string | null }[]) {
  const seen = new Set<string>();
  const kept: typeof docs = [];
  for (const d of docs) {
    let hash = d.fileHash;
    if (!hash) {
      const res = await readBlob(d.fileUrl);
      if (!res.ok) throw new Error(`no se pudo bajar ${d.fileName} (${res.status})`);
      hash = createHash("sha256").update(Buffer.from(await res.arrayBuffer())).digest("hex");
      await prisma.documentAnalysis.update({ where: { id: d.id }, data: { fileHash: hash } });
    }
    if (seen.has(hash)) {
      await prisma.documentAnalysis.delete({ where: { id: d.id } });
      continue;
    }
    seen.add(hash);
    kept.push({ ...d, fileHash: hash });
  }
  return kept;
}

async function processInbound(row: Inbound, mode: AgenteBandejaMode, deadlineAt: number): Promise<BandejaOutcome> {
  const out = (result: BandejaOutcome["result"], detail: string): BandejaOutcome => ({ id: row.id, from: row.fromEmail, result, detail });

  const isWa = row.channel === "WHATSAPP";
  // Adjuntos aún sin bajar de Graph (la sincronización los reintenta): a la próxima pasada.
  // En WhatsApp mediaJson vacío = no hay adjunto (o no se pudo guardar en Blob): sigue y va a borrador.
  if (row.mediaJson == null && !isWa) return out("skipped", "adjuntos pendientes de sincronizar");
  // WhatsApp entrega cada foto como un mensaje: la ráfaga entera es una sola petición.
  const hermanos = await hermanosDeRafaga(row);
  if (isWa && rafagaAbierta([row, ...hermanos], Date.now())) return out("skipped", "WhatsApp aún llegando: se espera a la ráfaga entera");
  const mensajes = [row, ...hermanos].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  const hasMedia = mensajes.some((m) => Array.isArray(m.mediaJson) && m.mediaJson.length > 0);

  // Hilo: con presupuesto o pedido → Juan. Si ya contestamos (agente o Juan, p. ej. pidiendo
  // el documento) y el cliente responde CON adjuntos, se procesa: es el caso más común. Un
  // hilo que Juan empezó desde Outlook no tiene fila previa y se procesa como nuevo.
  if (row.conversationId) {
    const previos = await prisma.inboundEmail.findMany({
      where: { id: { not: row.id }, conversationId: row.conversationId },
      select: { status: true, quoteId: true, orderReference: true },
    });
    if (previos.some((p) => p.quoteId || p.orderReference)) return out("skipped", "hilo con presupuesto o pedido");
    if (previos.length > 0 && !hasMedia) return out("skipped", "mensaje de un hilo ya abierto, sin adjuntos");
  }
  // Solo leads nuevos: si desde la sincronización el remitente ya tiene presupuesto o pedido
  // (p. ej. otro email suyo procesado antes en esta misma pasada), se casa y se deja a Juan.
  const match = await matchClientContext(row.fromEmail, row.fromPhone);
  if (match.quoteId || match.orderReference) {
    await prisma.inboundEmail.update({
      where: { id: row.id },
      data: { customerId: row.customerId || match.customerId, quoteId: match.quoteId, orderReference: match.orderReference },
    });
    return out("skipped", "cliente con presupuesto o pedido");
  }

  // Candado: NEW → DRAFTED con marca. Solo una pasada se queda con el email; si la
  // ejecución muere a medias, la marca queda a la vista en la bandeja.
  const claim = await prisma.inboundEmail.updateMany({
    where: { id: row.id, status: "NEW", quoteId: null },
    data: { status: "DRAFTED", draftSubject: CLAIM_SUBJECT, draftBody: "El agente de bandeja empezó con este email y no terminó: respóndelo a mano.", draftedAt: new Date() },
  });
  if (claim.count === 0) return out("skipped", "ya lo tomó otra pasada");
  const porTomar = hermanos.filter((h) => h.status === "NEW").map((h) => h.id);
  if (porTomar.length) {
    await prisma.inboundEmail.updateMany({
      where: { id: { in: porTomar }, status: "NEW", quoteId: null },
      data: { status: "DRAFTED", draftSubject: CLAIM_SUBJECT, draftBody: "El agente de bandeja empezó con este WhatsApp (ráfaga) y no terminó: respóndelo a mano.", draftedAt: new Date() },
    });
  }

  const text = hermanos.length ? mensajes.map((m) => m.bodyText || "").filter(Boolean).join("\n") : `${row.subject}\n${row.bodyText || row.bodyPreview}`;
  const lang = replyLang(text);
  const name = greetingName(row.fromName);
  const askDeadline = !mentionsDeadline(text);
  const subject = `RE: ${row.subject}`.slice(0, 250);
  const via = isWa ? "WhatsApp" : "email";
  const contactId = isWa ? row.fromPhone || row.fromEmail : row.fromEmail;
  const who = row.fromName ? `${row.fromName} (${contactId})` : contactId;
  const waText = buildWhatsAppAsk({ lang, name });
  const smsMax = isWa ? 480 : 300;
  const waTail = isWa ? ` · Texto WhatsApp: «${waText}»` : "";

  // 1. Adjuntos → expediente exp:<ref> (un WhatsApp: uno por mensaje de la ráfaga con adjuntos).
  const exp = await buildExpedientesDe(mensajes.filter((m) => m.id === row.id || (Array.isArray(m.mediaJson) && m.mediaJson.length > 0)));
  if (!exp.ref) {
    await saveDraft(row, subject, isWa ? waText : buildNoDocDraft({ lang, name }));
    await sms(
      `${isWa ? "WhatsApp" : "Email"} de ${who} sin documento${exp.skipped.length ? ` (adjuntos no válidos: ${exp.skipped.join(", ")})` : ""}: borrador listo en ${abs(hrefBandeja(), SITE)}${waTail}`,
      `agente_bandeja_sin_doc ${row.id}`,
      smsMax
    );
    return out("drafted", "sin documento");
  }
  const ref = exp.ref;
  const sesiones = exp.refs.map((r) => `exp:${r}`);
  const builderUrl = abs(hrefMontarDeBandeja({ inbox: row.id, exp: ref, casoId: exp.casoId, fichaOn: fichaPresupuestoOn(), lecturaOn: lecturaConstructorOn() }), SITE);
  // «Lo estamos revisando» solo cuando el precio lo pone Juan (francés) o el idioma está sin leer.
  const holding = async (reason: string, nota: string): Promise<BandejaOutcome> => {
    await saveDraft(row, subject, isWa ? waText : buildHoldingDraft({ lang, name, askDeadline }));
    await sms(`Agente bandeja: ${via} de ${who} sin precio automático (${short(reason, 120)}). ${nota} Presupuesto: ${builderUrl}${waTail}`, `agente_bandeja_manual ${row.id}`, smsMax);
    return out("drafted", reason);
  };
  const precioPedido = async (reason: string, s: Extract<PedidoResultado, { ok: true }>, avisar: boolean): Promise<BandejaOutcome> => {
    await saveDraft(row, subject, isWa ? waText : buildPriceAskedDraft({ lang, name, askDeadline }));
    if (avisar) {
      await sms(
        `Agente bandeja: ${via} de ${who} sin tarifa (${short(reason, 100)}). Precio pedido a lavori ${s.ref}${s.repetido ? " (la misma de antes)" : ""} → ${s.nombres.join(", ") || "jurado"}. Acuse en ${abs(hrefBandeja(), SITE)}${waTail}`,
        `agente_bandeja_lavori ${row.id}`,
        smsMax
      );
    }
    return out("drafted", `${reason} · precio pedido a lavori ${s.ref}`);
  };
  // Fuera de la casa, sin solicitud no hay acuse: nota interna + alarma por dos canales.
  const sinAcuse = async (motivo: string, alarmado: boolean): Promise<BandejaOutcome> => {
    await saveDraft(row, subject, buildSinAcuseNote(motivo));
    if (!alarmado) await alarmaStaff(`${via} de ${who}: ${short(motivo, 160)}. Sin solicitud a lavori ni acuse al cliente. Presupuesto: ${builderUrl}`, `agente_bandeja_sin_solicitud ${row.id}`);
    return out("drafted", `sin solicitud ni acuse: ${motivo}`);
  };
  /** Sin precio automático. `pedir` = los documentos están completos y se puede pedir precio a lavori. */
  const manual = async (reason: string, pedir = true): Promise<BandejaOutcome> => {
    const lead = await leadFromPuertaSession(`exp:${ref}`);
    const carril = carrilSinTarifa(lead?.sourceLang, lead?.targetLang);
    if (carril.kind === "casa") return holding(reason, "Sin solicitud a lavori (precio de Juan).");
    if (carril.kind === "desconocido") return holding(reason, "Idioma sin leer: sin solicitud a lavori.");
    if (carril.kind === "sin_jurado") return holding(reason, "Idioma sin jurado en lavori: sin solicitud.");
    const s =
      pedir && sesiones.length === 1 && lead?.sourceLang
        ? await pedirPrecioSinTarifa({
            casoId: exp.casoId,
            docs: lead.docs.map((d) => ({ url: d.url, name: d.name || "documento", hash: d.hash ?? null })),
            sourceLang: lead.sourceLang,
            targetLang: lead.targetLang,
            words: lead.words,
            expedienteRef: ref,
            contacto: { email: isWa ? "" : row.fromEmail, phone: row.fromPhone, name: row.fromName },
            createdBy: isWa ? "bandeja-whatsapp" : "bandeja-email",
          })
        : null;
    if (acuseSinPrecio(carril, s) === "precio_pedido" && s?.ok) return precioPedido(reason, s, true);
    return sinAcuse(`${carril.par}: ${reason}${s && !s.ok ? ` · solicitud a lavori fallida: ${s.error}` : pedir ? "" : " · documentos incompletos, no se pide precio"}`, false);
  };

  // Caso Paulette 2026-00406: un ZIP descartado en silencio dio un presupuesto de 1 de 14 documentos.
  const unread = unreadAttachmentsReason(exp.skipped);
  if (unread) return manual(unread, false);
  const vacios = isWa ? whatsappsVacios(mensajes) : 0;
  if (vacios) return manual(`${vacios} WhatsApp sin texto ni archivo guardado (falló la descarga del adjunto): presupuestar solo el resto se queda corto`, false);

  // 2. Presupuesto ya existente para este expediente (builder o pasada anterior): no se crea otro.
  const previo = await prisma.quote.findFirst({
    where: { deletedAt: null, expedienteRef: { in: exp.refs.flatMap((r) => [r, `puerta:exp:${r}`]) } },
    select: { quoteNumber: true },
  });
  if (previo) return holding(`el expediente ya tiene el presupuesto ${previo.quoteNumber}`, "Sin solicitud a lavori (ya hay presupuesto).");

  // Enviar: sella el presupuesto sin el email estándar y responde por el hilo.
  const enviarEnHilo = async (quote: { id: string; quoteNumber: string; publicToken: string }, replyInput: QuoteReplyInput, totalEur: number): Promise<BandejaOutcome> => {
    const { finalizeAndSendQuote } = await import("@/lib/quote-send");
    const sent = await finalizeAndSendQuote({
      quoteId: quote.id,
      actorEmail: ACTOR,
      skipEmail: true,
      requireDraft: true,
      ...(!replyInput.isFr ? { channelPriceSource: "learned-rate" as const } : {}),
    });
    const pdfName = `Presupuesto-${quote.quoteNumber}.pdf`;
    const pdf = (await fetchFileAsAttachment(sent.pdfUrl, pdfName)) || (await fetchFileAsAttachment(sent.pdfUrl, pdfName));
    const body = buildQuoteReply({ ...replyInput, pdfLink: pdf ? null : quoteFileLink(sent.pdfUrl, quote.publicToken) });
    try {
      await replyToInboxMessage(row.graphId, { html: renderClientMessageHtml(body, { houseSignature: !replyInput.isFr }), subject, attachments: pdf ? [pdf] : [] });
    } catch (err) {
      await saveDraft(row, subject, body, quote.id);
      await sms(
        `URGENTE agente bandeja: ${quote.quoteNumber} quedó ENVIADO pero la respuesta a ${row.fromEmail} falló. Responde a mano desde ${abs(hrefBandeja(), SITE)} (borrador listo)`,
        `agente_bandeja_reply_fallo ${quote.quoteNumber}`
      );
      return out("error", `${quote.quoteNumber} enviado sin respuesta en el hilo: ${short(String((err as Error)?.message || err), 150)}`);
    }

    const now = new Date();
    await prisma.inboundEmail.update({
      where: { id: row.id },
      data: { status: "REPLIED", replySubject: subject, replyBody: body, repliedAt: now, repliedBy: ACTOR, quoteId: quote.id },
    });
    await prisma.messageLog
      .create({
        data: { quoteId: quote.id, channel: "EMAIL", type: "INBOX_REPLY", recipient: row.fromEmail, subject, body, sentAt: now, status: "SENT" },
      })
      .catch((e) => console.error("[agente-bandeja] messageLog falló", e));
    await sms(`Agente bandeja: presupuesto ${quote.quoteNumber} (${totalEur.toFixed(2)} €) enviado a ${row.fromEmail}`, `agente_bandeja_enviado ${quote.quoteNumber}`);
    return out("sent", quote.quoteNumber);
  };

  const viejo = async (): Promise<BandejaOutcome> => {
    // El camino viejo lee un solo expediente: una ráfaga de varios mensajes con adjuntos daría un presupuesto de 1 de N.
    if (sesiones.length > 1) return manual(`ráfaga de ${sesiones.length} WhatsApp con adjuntos: el camino viejo no los junta`, false);
    // 3. Leer los documentos (sin repetidos: el mismo archivo adjunto dos veces cuenta una).
    const allDocs = await prisma.documentAnalysis.findMany({
      where: { sessionToken: `exp:${ref}` },
      orderBy: { createdAt: "asc" },
      select: { id: true, fileName: true, fileUrl: true, mimeType: true, fileHash: true },
    });
    const docs = await dedupeByHash(allDocs);
    if (docs.length > MAX_DOCS) return manual(`${docs.length} archivos (más de ${MAX_DOCS})`);
    const segments: (Segment & { fileUrl: string })[] = [];
    let split = false;
    for (const d of docs) {
      const r = await analyzeExpedienteDocument(d.id, { deadlineAt });
      if (!r.ok) return manual(`no se pudo leer ${d.fileName}: ${r.error}`);
      if (r.run.degraded) return manual(`segmentación dudosa en ${d.fileName}`);
      if (r.split) split = true;
      for (const s of r.run.documents) segments.push({ ...segmentFromAnalysis(s.analysis, d.fileName), fileUrl: d.fileUrl });
    }
    const check = planBandejaLote({ attachments: allDocs.length, files: docs, segs: segments });
    if (check.kind === "manual") return manual(check.reason);

    // 4. Precio.
    let quoteId: string;
    let items: { label: string; labelFr?: string | null; pages: number | null }[] = [];
    let evaluated: Awaited<ReturnType<typeof evaluateCapped>>;
    if (check.lane === "fr") {
      const fr = await quoteFr({
        segments,
        contacto: { email: isWa ? "" : row.fromEmail, phone: row.fromPhone, name: row.fromName },
        expedienteRef: ref,
        locale: lang,
        autoPricedBy: "agente-bandeja",
        actor: ACTOR,
        groupRepeated: check.groupRepeated,
        onQuoteCreated: async (id) => {
          await prisma.inboundEmail.update({ where: { id: row.id }, data: { quoteId: id } });
        },
      });
      if (!fr.ok) return manual(fr.reason);
      quoteId = fr.quoteId;
      items = fr.items;
      evaluated = { quote: fr.quote, decision: fr.decision, totalEur: fr.totalEur, netEur: fr.netEur };
    } else {
      // El tarifario lee la fila del archivo, no los segmentos: un PDF con varios documentos va a mano.
      if (isWa) return manual("WhatsApp fuera de francés: precio a mano");
      if (split) return manual("un archivo trae varios documentos: el tarifario no los separa");
      const auto = await autoQuoteFromPuertaSession({
        sessionToken: `exp:${ref}`,
        contactEmail: row.fromEmail,
        contactPhone: "",
        contactName: row.fromName,
        locale: lang,
        autoSend: false,
      });
      if (!auto.ok) return manual(auto.reason);
      quoteId = auto.quoteId;
      await prisma.inboundEmail.update({ where: { id: row.id }, data: { quoteId } });
      evaluated = await evaluateCapped(quoteId, false);
    }

    // 5. ¿Sale solo? Mismas guardas que el tarifario; FR con opt-in explícito.
    const quote = evaluated.quote;
    if (!quote) return manual("presupuesto no disponible tras crearlo");
    // Tarifario: lo que se traduce, tal cual las líneas del presupuesto.
    if (check.lane === "tarifario") items = quote.lines.map((l) => ({ label: l.description, pages: null }));
    const { totalEur, netEur, decision } = evaluated;
    const isFr = check.lane === "fr";
    let action = withForcedDraft(bandejaAction(mode, decision, { fr: isFr, learnedAutosend: isLearnedAutosendOn(), channel: row.channel }), check.forceDraft);
    if (action.action === "send" && isFr) {
      const cap = await frAutoCap().catch(() => "cupo diario sin comprobar");
      if (cap) action = { action: "draft", reasons: [cap] };
    }
    if (action.action === "send" && deadlineAt - Date.now() < SEND_MIN_REMAINING_MS) {
      action = { action: "draft", reasons: [SIN_TIEMPO_ENVIO] };
    }
    const reviewUrl = abs(hrefPresupuesto(quote.id), SITE);
    const replyInput: QuoteReplyInput = {
      lang,
      name,
      items,
      netEur,
      totalEur,
      deliveryTerm: quote.deliveryTerm || FR_DELIVERY_TERM,
      isFr,
      payUrl: `${SITE}/q/${quote.publicToken}`,
      askDeadline,
      askHowKnown: true,
    };

    if (action.action === "draft") {
      const { recordCarrilHold } = await import("@/lib/autoenvio-150-holds");
      // «Sin tiempo en esta pasada» no es un freno del carril: no retiene.
      const frenos = action.reasons.filter((r) => r !== SIN_TIEMPO_ENVIO);
      if (frenos.length) await recordCarrilHold(quote.id, quote.quoteNumber, frenos, "agente-bandeja");
      await saveDraft(row, subject, isWa ? waText : buildQuoteReply({ ...replyInput, draftOf: { quoteNumber: quote.quoteNumber } }), quote.id);
      const head = isWa ? "Agente bandeja (WhatsApp, borrador)" : mode === "draft" ? "Agente bandeja (borrador)" : "Agente bandeja: NO sale solo";
      await sms(
        `${head}: presupuesto ${quote.quoteNumber} (${totalEur.toFixed(2)} €) para ${isWa ? who : row.fromEmail}${(mode !== "draft" && !isWa) || check.forceDraft ? ` — ${short(action.reasons[0] || "", 100)}` : ""}. Ficha: ${reviewUrl} · respuesta en ${abs(hrefBandeja(), SITE)}${waTail}`,
        `agente_bandeja_borrador ${quote.quoteNumber}`,
        smsMax
      );
      return out("drafted", `${quote.quoteNumber}: ${action.reasons.join("; ")}`);
    }

    if (isWa) throw new Error("WhatsApp nunca se envía solo");
    return enviarEnHilo(quote, replyInput, totalEur);
  };

  // Camino viejo (segmentación por archivo): solo como red de caída escrita, BANDEJA_LECTURA=off | shadow.
  const modoLectura = bandejaLecturaModo(process.env.BANDEJA_LECTURA);
  if (modoLectura === "off") return viejo();
  const casoId = exp.casoId;
  if (!casoId) return manual("el expediente quedó sin caso (falló el resolver): presupuesto a mano", false);
  const vistos = new Set<string>();
  const archivos = (await Promise.all(sesiones.map((s) => filesOfSource({ casoId: null, sessionKey: s, quoteId: null })))).flat().filter((a) => !vistos.has(a.url) && Boolean(vistos.add(a.url)));
  const input: PresupuestarInput = {
    casoId,
    sessionKey: `exp:${ref}`,
    archivos,
    origen: isWa ? "bandeja-whatsapp" : "bandeja-email",
    quien: who,
    expedienteRef: ref,
    contacto: { email: isWa ? "" : row.fromEmail, phone: row.fromPhone, name: row.fromName },
    locale: lang,
    notas: short(text, 2000),
    receivedAt: Math.min(Date.now(), deadlineAt - SEND_MIN_REMAINING_MS - READ_DEADLINE_MS),
  };

  if (modoLectura === "shadow") {
    return conSombra(viejo, {
      hayTiempo: () => deadlineAt - Date.now() >= START_MIN_REMAINING_MS,
      leer: () => leerCaso(presupuestarDeps, input),
      resumenViejo: async (o) => {
        const quoteId = (await prisma.inboundEmail.findUnique({ where: { id: row.id }, select: { quoteId: true } }))?.quoteId;
        const q = quoteId ? await prisma.quote.findUnique({ where: { id: quoteId }, select: { total: true, lines: { select: { description: true, quantity: true, unitPrice: true } } } }) : null;
        return {
          totalEur: q ? Number(q.total) : null,
          lineas: (q?.lines ?? []).map((l) => ({ descripcion: l.description, eur: Number(l.unitPrice) * Number(l.quantity) })),
          detalle: `${o.result}: ${o.detail}`,
        };
      },
      evento: (payload) => rastroSombra(casoId, row.id, payload),
    });
  }

  // on: la función única del caso decide todos los pares (fr>es con la tarifa de Juan, el resto con el tarifario).
  const r = await presupuestarCaso(presupuestarDeps, input);
  if (r.kind === "sin_lectura") return manual(`lectura del lote: ${r.motivo}`);
  const hecho = r.pares.find((p): p is Extract<ParResultado, { estado: "borrador" }> => p.estado === "borrador");
  if (!hecho) {
    const fallida = r.pares.find((p) => p.estado === "sin_solicitud");
    if (fallida && "detalle" in fallida) return sinAcuse(`${fallida.par}: ${fallida.detalle}`, true);
    const pedida = r.pares.find((p): p is Extract<ParResultado, { estado: "solicitud" }> => p.estado === "solicitud");
    if (pedida) return precioPedido(pedida.detalle, { ok: true, ref: pedida.ref, nombres: pedida.nombres, repetido: pedida.repetido }, false);
    return holding(r.pares.map((p) => `${p.par}: ${"detalle" in p ? p.detalle : ""}`).join("; "), "Sin solicitud a lavori (precio de Juan).");
  }
  const q = await prisma.quote.findUniqueOrThrow({ where: { id: hecho.borrador.quoteId }, select: { id: true, publicToken: true, quoteNumber: true, deliveryTerm: true, lines: { select: { description: true } } } });
  const replyInput: QuoteReplyInput = {
    lang,
    name,
    items: q.lines.map((l) => ({ label: l.description, pages: null })),
    netEur: hecho.borrador.netEur,
    totalEur: hecho.borrador.totalEur,
    deliveryTerm: q.deliveryTerm || FR_DELIVERY_TERM,
    isFr: hecho.par === "FR>ES",
    payUrl: `${SITE}/q/${q.publicToken}`,
    askDeadline,
    askHowKnown: true,
  };
  // Francés automático por email (orden de Juan, 10-dic-2026): FR>ES de 1-2 hojas, lectura limpia y cierre en verde.
  const frAuto = bandejaFrAutoMode(process.env.AGENTE_BANDEJA_FR_AUTO);
  const frCandidato = frAuto === "on" && (mode === "on" || mode === "fr") && !isWa && r.pares.length === 1 && hecho.par === "FR>ES";
  let auto: ReturnType<typeof casoFrAutoDecision> = { action: "draft", reasons: [SIEMPRE_BORRADOR] };
  if (frCandidato) {
    const fresh = await evaluateCapped(q.id, true).catch(() => null);
    const base = {
      frAuto,
      mode,
      channel: row.channel,
      realEmail: isRealClientEmail(row.fromEmail),
      documentos: r.lectura.documents.filter((d) => d.included).length,
      pares: r.pares.map((p) => (p.estado === "borrador" ? { par: p.par, estado: p.estado, porVerificar: p.porVerificar, paginas: p.paginas ?? [] } : { par: p.par, estado: p.estado })),
      review: frAutoReviewReasons(r.lectura, hecho.avisos ?? 0),
      decision: fresh?.quote ? fresh.decision : null,
      cap: null,
      timeLeftOk: deadlineAt - Date.now() >= SEND_MIN_REMAINING_MS,
    };
    auto = casoFrAutoDecision(base);
    if (auto.action === "send") {
      const cap = await frAutoCap().catch(() => "cupo diario sin comprobar");
      if (cap) auto = casoFrAutoDecision({ ...base, cap });
    }
  }
  if (auto.action === "send") return enviarEnHilo(q, replyInput, hecho.borrador.totalEur);
  await saveDraft(row, subject, isWa ? waText : buildQuoteReply({ ...replyInput, draftOf: { quoteNumber: q.quoteNumber } }), hecho.borrador.quoteId);
  if (frCandidato) {
    const frenos = auto.reasons.filter((x) => x !== SIN_TIEMPO_ENVIO);
    if (frenos.length) {
      const { recordCarrilHold } = await import("@/lib/autoenvio-150-holds");
      await recordCarrilHold(q.id, q.quoteNumber, frenos, "agente-bandeja");
    }
    await sms(
      `Agente bandeja: FR ${q.quoteNumber} (${hecho.borrador.totalEur.toFixed(2)} €) para ${row.fromEmail} NO sale solo — ${short(auto.reasons[0] || "", 100)}. Ficha: ${abs(hrefPresupuesto(q.id), SITE)} · respuesta en ${abs(hrefBandeja(), SITE)}`,
      `agente_bandeja_borrador ${q.quoteNumber}`
    );
  }
  return out("drafted", `${q.quoteNumber}: ${auto.reasons.join("; ")}`);
}
