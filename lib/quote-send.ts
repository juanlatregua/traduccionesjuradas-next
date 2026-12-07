// lib/quote-send.ts — Finalizar y enviar un presupuesto (PDF + email + WhatsApp +
// transiciones de pedidos enlazados). Chokepoint único: lo usan el botón Enviar
// del staff (POST /api/quotes/[id]/finalize-send) y el agente de precios
// (lib/learned-rates.ts) cuando emite un presupuesto solo.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decimalToNumber } from "@/lib/quotes";
import { buildQuotePdfBuffer, hashPdf, uploadFinalQuotePdf } from "@/lib/quote-pdf";
import { buildPayLinkEmail, buildWhatsAppPayText, payLinkDecorFromQuote, renderPayLinkEmailHtml } from "@/lib/quote-messages";
import { sendQuoteEmailWithRetry, isPlaceholderEmail } from "@/lib/quote-email";
import { transitionWorkflowState } from "@/lib/workflow-server";
import { sealClosedPriceQuote } from "@/lib/lavori-directo";
import { checkQuoteLinesMargin, verifyTranslatorChannelPrice, notifyMarginOverride, MARGIN_BLOCK_CODE, CHANNEL_BLOCK_CODE } from "@/lib/quote-margin";
import { abs, hrefPresupuesto } from "./staff-links.ts";
import { frozenSendBlocked } from "./precio-tras-envio-math.ts";
import { resolveQuoteJurado } from "@/lib/quote-jurado-server";
import { needsJuradoAlert, type QuoteJurado } from "@/lib/quote-jurado";
import { sendMail } from "@/lib/azure-mail";
import { compararPropuesta } from "@/lib/caso/aprendizaje.ts";
import type { QuotePayload } from "@/lib/lectura-constructor/lines.ts";
import { candadoVerificacion, VERIFY_BLOCK_CODE } from "./quote-verify.ts";

export class QuoteSendError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const MAX_EMAIL_ATTACH_BYTES = 15 * 1024 * 1024;

// Pedidos enlazados: el pago va por el enlace firmado del pedido, no por /q.
async function resolveQuotePayUrl(quote: { publicToken: string }, linkedOrderReference: string | null) {
  if (linkedOrderReference) {
    const { buildSignedOrderUrl } = await import("@/lib/order-token");
    return buildSignedOrderUrl(linkedOrderReference, "pagar");
  }
  const baseUrl = (process.env.NEXTAUTH_URL || "https://www.traduccionesjuradas.net").replace(/\/$/, "");
  return `${baseUrl}/q/${quote.publicToken}`;
}

type QuoteForPdf = Prisma.QuoteGetPayload<{ include: { lines: true } }>;

// PDF final del presupuesto: lo usan el envío y el reenvío, para que el PDF de /q
// y el adjunto reflejen siempre las líneas vigentes (editar un SENT cambia el total).
export async function buildAndUploadFinalQuotePdf(quote: QuoteForPdf, payUrl: string, jurado?: QuoteJurado) {
  const j = jurado ?? (await resolveQuoteJurado(quote, { persist: true }));
  const pdfBuffer = buildQuotePdfBuffer({
    quoteNumber: quote.quoteNumber,
    customerName: quote.customerName,
    customerEmail: quote.customerEmail,
    sourceLang: quote.sourceLang,
    targetLang: quote.targetLang,
    deliveryType: quote.deliveryType,
    issuedAt: quote.issuedAt,
    validUntil: quote.validUntil,
    subtotal: decimalToNumber(quote.subtotal),
    discountAmount: decimalToNumber(quote.discountAmount),
    shippingAmount: decimalToNumber(quote.shippingAmount),
    vatRate: decimalToNumber(quote.vatRate),
    vatAmount: decimalToNumber(quote.vatAmount),
    total: decimalToNumber(quote.total),
    payUrl,
    lines: quote.lines.map((line) => ({
      description: line.description,
      quantity: decimalToNumber(line.quantity),
      unitPrice: decimalToNumber(line.unitPrice),
      lineTotal: decimalToNumber(line.lineTotal),
    })),
    isDraft: false,
    notesLegal: quote.notesLegal,
    deliveryTerm: quote.deliveryTerm,
    holderNames: quote.holderNames,
    translatorName: j.name,
    translatorMaec: j.maec,
    paymentMethods: quote.paymentMethods,
    contactWhatsapp: quote.contactWhatsapp,
    lang: quote.pdfLang,
  });

  const pdfUrl = await uploadFinalQuotePdf({ quoteNumber: quote.quoteNumber, buffer: pdfBuffer });
  return { pdfBuffer, pdfUrl, pdfHash: hashPdf(pdfBuffer) };
}

export async function finalizeAndSendQuote(opts: {
  quoteId: string;
  actorEmail: string;
  skipEmail?: boolean;
  customSubject?: string;
  customBody?: string;
  // Confirmación explícita del staff para enviar por debajo del suelo de margen
  // o sin precio verificado en el canal (con aviso por email + SMS). Nunca se
  // pone sola: la pide el 409 del freno.
  overrideLowMargin?: boolean;
  // "learned-rate" = auto-presupuesto del tarifario: la tarifa APROBADA por Juan
  // ya es la verificación del canal (aprendida de precios reales de lavori).
  // "lavori-directo" = funnel directo: la base sale de la cifra líquida del
  // propio jurado y el coste de las líneas sale del mismo canal por construcción.
  channelPriceSource?: "learned-rate" | "lavori-directo";
  // Envío automático: solo toma el candado si el presupuesto sigue siendo un borrador.
  requireDraft?: boolean;
}): Promise<{ pdfUrl: string; payUrl: string; whatsappText: string; emailSent: boolean }> {
  const quote = await prisma.quote.findUnique({
    where: { id: opts.quoteId },
    include: { lines: { orderBy: { createdAt: "asc" } } },
  });
  if (!quote) throw new QuoteSendError("Presupuesto no encontrado.", 404);
  if (["PAID", "IN_PROGRESS", "DELIVERED", "EXPIRED"].includes(quote.status)) {
    throw new QuoteSendError(`No se puede enviar en estado ${quote.status}.`, 400);
  }
  const congelado = frozenSendBlocked(quote);
  if (congelado) throw new QuoteSendError(congelado, 409);
  // CANDADO DE VERIFICACIÓN (Juan, 7-dic-2026): este es el único camino al cliente. Con alguna línea marcada «por verificar»
  // ningún actor system:* envía (el borrador se queda); el Enviar de una persona es la verificación y limpia las marcas.
  const verificacion = candadoVerificacion(opts.actorEmail, quote.lines);
  if (verificacion.action === "block") throw new QuoteSendError(`${VERIFY_BLOCK_CODE}: ${verificacion.detail}`, 409);

  // Candado de envío (Juan, 18-sep-2026): entre generar el PDF y sellar el envío
  // hay segundos en los que el presupuesto sigue DRAFT; sin esta marca, la cifra
  // de un jurado que llega justo ahí reescribía precios bajo el PDF ya enviado.
  const claimedAt = new Date();
  const stale = new Date(claimedAt.getTime() - 10 * 60 * 1000);
  const claim = await prisma.quote.updateMany({
    where: { id: quote.id, ...(opts.requireDraft ? { status: "DRAFT" as const, sentAt: null } : {}), OR: [{ sendingAt: null }, { sendingAt: { lt: stale } }] },
    data: { sendingAt: claimedAt },
  });
  if (claim.count === 0) {
    throw new QuoteSendError(opts.requireDraft ? "El presupuesto ya no es un borrador (o se está enviando): no se envía solo." : "Este presupuesto se está enviando ahora mismo. Espera unos segundos.", 409);
  }

  // Cualquier fallo (freno de margen/canal, Blob, email) suelta el candado: si no,
  // el reintento con «Enviar igualmente» chocaba 10 min con «se está enviando».
  try {
    const baseUrl = (process.env.NEXTAUTH_URL || "https://www.traduccionesjuradas.net").replace(/\/$/, "");

    // FRENO DE MARGEN (Juan, 31-ago-2026): este es el único camino por el que un
    // presupuesto llega al cliente, y hasta hoy no miraba el coste ni una vez.
    const marginCheck = checkQuoteLinesMargin({
      sourceLang: quote.sourceLang,
      targetLang: quote.targetLang,
      discountCents: Math.round(decimalToNumber(quote.discountAmount) * 100),
      lines: quote.lines.map((l) => ({
        description: l.description,
        quantity: Number(l.quantity) || 1,
        unitPrice: decimalToNumber(l.unitPrice),
        supplierUnitCost: l.supplierUnitCost == null ? null : decimalToNumber(l.supplierUnitCost),
      })),
    });
    // SEGUNDA GUARDA — PROCEDENCIA (Juan, 31-ago-2026, "lo más importante"): en
    // no-francés el precio previo del traductor tiene que existir EN EL CANAL.
    // La aritmética no ve un coste inventado; esta sí. Sin channelPriceSource
    // explícito (p. ej. Juan envía desde la UI un DRAFT retenido del funnel
    // directo), se deriva de autoPricedBy: la tarifa/base ya viene del canal.
    const channelPriceSource =
      opts.channelPriceSource ?? (quote.autoPricedBy === "lavori-directo" ? "lavori-directo" : undefined);
    const channelCheck =
      channelPriceSource === "learned-rate" || channelPriceSource === "lavori-directo"
        ? ({ ok: true } as const)
        : await verifyTranslatorChannelPrice({
            quoteId: quote.id,
            expedienteRef: quote.expedienteRef,
            autoPricedBy: quote.autoPricedBy,
            sourceLang: quote.sourceLang,
            targetLang: quote.targetLang,
            lines: quote.lines.map((l) => ({
              quantity: Number(l.quantity) || 1,
              unitPrice: decimalToNumber(l.unitPrice),
              supplierUnitCost: l.supplierUnitCost == null ? null : decimalToNumber(l.supplierUnitCost),
            })),
          });

    const bloqueo = !marginCheck.ok
      ? { code: MARGIN_BLOCK_CODE, detail: marginCheck.detail }
      : !channelCheck.ok
        ? { code: CHANNEL_BLOCK_CODE, detail: channelCheck.detail }
        : null;
    if (bloqueo) {
      if (!opts.overrideLowMargin) {
        throw new QuoteSendError(`${bloqueo.code}: ${bloqueo.detail}`, 409);
      }
      // Override: se avisa por dos canales ANTES de enviar, con await.
      await notifyMarginOverride({
        kind: "presupuesto",
        label: quote.quoteNumber,
        actorEmail: opts.actorEmail,
        detail: bloqueo.detail,
        url: abs(hrefPresupuesto(quote.id), baseUrl),
        action: "enviado",
        quoteId: quote.id,
      });
    }

    await sealClosedPriceQuote(quote.id).catch((err) => console.error("[quote-send] sellado NL/PT/DE fallo:", err));

    // Pedidos enlazados: el pago va por el enlace firmado del pedido, no por /q.
    const linkedOrders = await prisma.order.findMany({
      where: { quoteId: quote.id },
      select: { id: true, reference: true, events: { orderBy: { createdAt: "desc" }, take: 30 } },
    });
    const payUrl = await resolveQuotePayUrl(quote, linkedOrders[0]?.reference ?? null);

    const jurado = await resolveQuoteJurado(quote, { persist: true });
    const { pdfBuffer, pdfUrl, pdfHash } = await buildAndUploadFinalQuotePdf(quote, payUrl, jurado);

    // Sin email si el staff lo pide o si el email es marcador de WhatsApp (no
    // entregable). El PDF y el texto de WhatsApp se generan igual.
    const placeholderEmail = isPlaceholderEmail(quote.customerEmail);
    const doSendEmail = !opts.skipEmail && !placeholderEmail;

    const plazoMatch = quote.notesLegal?.match(/Plazo de entrega:\s*([^.]+)/);
    // El mensaje enseña el total del presupuesto: el enlace tiene que cobrar ese mismo importe, y /q
    // cobra el total vivo (el amountCents de un pedido enlazado no sigue a las ediciones).
    const msgData = {
      name: quote.customerName || "cliente",
      payUrl: `${baseUrl}/q/${quote.publicToken}`,
      lang: quote.pdfLang,
      totalEur: decimalToNumber(quote.total),
      balanceEur: decimalToNumber(quote.balanceAmount),
      sourceLang: quote.sourceLang,
      targetLang: quote.targetLang,
      deliveryTerm: quote.deliveryTerm || (plazoMatch ? plazoMatch[1].trim() : null),
      deliveryType: quote.deliveryType,
      vatExempt: Number(quote.vatRate) <= 0,
      translatorName: jurado.name,
      translatorMaec: jurado.maec,
    };
    const standardCopy = buildPayLinkEmail(msgData);
    const customSubject = String(opts.customSubject || "").trim();
    const customBody = String(opts.customBody || "").trim();
    const emailCopy = customSubject && customBody ? { subject: customSubject.slice(0, 200), body: customBody.slice(0, 8000) } : standardCopy;
    let sendResult: { providerId?: string | null } = {};
    if (doSendEmail) {
      // El PDF va ADJUNTO, no solo enlazado: el cliente lo quiere para guardarlo,
      // imprimirlo o reenviarlo a su gestor, y el enlace obliga a un paso mas (y no
      // sirve sin conexion). Ya lo tenemos en memoria, no hay que volver a bajarlo.
      const attachments =
        pdfBuffer.length > 0 && pdfBuffer.length <= MAX_EMAIL_ATTACH_BYTES
          ? [{
              name: `Presupuesto-${quote.quoteNumber}.pdf`,
              contentType: "application/pdf",
              contentBytes: pdfBuffer.toString("base64"),
            }]
          : [];
      if (!attachments.length) {
        console.warn(`[quote-send] ${quote.quoteNumber}: PDF de ${pdfBuffer.length} bytes, se envia el email SOLO con enlace.`);
      }
      sendResult = await sendQuoteEmailWithRetry({ to: quote.customerEmail, subject: emailCopy.subject, body: emailCopy.body, html: renderPayLinkEmailHtml(emailCopy.body, payLinkDecorFromQuote(quote)), attachments });
    }

    const whatsappBody = buildWhatsAppPayText(msgData);

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.quote.update({
        where: { id: quote.id },
        data: {
          pdfUrl,
          pdfHash,
          status: quote.status === "DRAFT" ? "SENT" : quote.status,
          sentAt: quote.sentAt || now,
          adminSentBy: opts.actorEmail,
          sendingAt: null,
        },
      });
      if (verificacion.action === "clear") await tx.quoteLine.updateMany({ where: { quoteId: quote.id }, data: { verifyReasons: [] } });
      if (doSendEmail) {
        await tx.messageLog.create({
          data: {
            quoteId: quote.id,
            channel: "EMAIL",
            type: quote.sentAt ? "RESEND_PAY_LINK" : "PAY_LINK",
            recipient: quote.customerEmail,
            subject: emailCopy.subject,
            body: emailCopy.body,
            sentAt: now,
            providerId: sendResult.providerId,
            status: "SENT",
          },
        });
      }
      await tx.messageLog.create({
        data: {
          quoteId: quote.id,
          channel: "WHATSAPP",
          type: "DRAFT_WHATSAPP",
          recipient: quote.customerPhone || quote.customerEmail,
          subject: null,
          body: whatsappBody,
          sentAt: null,
          providerId: null,
          status: "DRAFT",
        },
      });
    });

    if (!quote.sentAt) await registrarPropuestoVsEnviado(quote, opts.actorEmail).catch((err) => console.error("[quote-send] propuesto vs enviado", err));

    // Pedidos enlazados: PENDIENTE_REVISION → PRESUPUESTO_ENVIADO → PENDIENTE_PAGO.
    for (const linkedOrder of linkedOrders) {
      try {
        const wasAutoQuote = quote.adminCreatedBy === "system:auto";
        let adminModified = false;
        if (wasAutoQuote) {
          const autoQuoteEvent = linkedOrder.events.find((e: any) => e.type === "order.auto_quote_created");
          if (autoQuoteEvent) {
            const originalTotal = Number((autoQuoteEvent.payload as any)?.total ?? 0);
            adminModified = Math.abs(originalTotal - decimalToNumber(quote.total)) > 0.01;
          }
        }
        const firstLine = quote.lines[0];
        await prisma.orderEvent.create({
          data: {
            orderId: linkedOrder.id,
            type: "order.quote_final_snapshot",
            message: `Snapshot final del presupuesto ${quote.quoteNumber} al enviar.`,
            payload: {
              quoteId: quote.id,
              quoteNumber: quote.quoteNumber,
              finalWords: firstLine ? decimalToNumber(firstLine.quantity) : 0,
              finalUnitPrice: firstLine ? decimalToNumber(firstLine.unitPrice) : 0,
              finalSubtotal: decimalToNumber(quote.subtotal),
              finalTotal: decimalToNumber(quote.total),
              linesCount: quote.lines.length,
              adminModified,
              sentBy: opts.actorEmail,
            },
          },
        });
        await transitionWorkflowState({
          reference: linkedOrder.reference,
          to: "PRESUPUESTO_ENVIADO",
          actorEmail: opts.actorEmail,
          reason: `Presupuesto ${quote.quoteNumber} enviado al cliente.`,
        });
        await transitionWorkflowState({
          reference: linkedOrder.reference,
          to: "PENDIENTE_PAGO",
          actorEmail: opts.actorEmail,
          reason: `Pago habilitado tras envio de presupuesto ${quote.quoteNumber}.`,
        });
        await prisma.orderEvent.create({
          data: {
            orderId: linkedOrder.id,
            type: "order.quote_sent_payment_enabled",
            message: `Presupuesto ${quote.quoteNumber} enviado. Pago habilitado.`,
            payload: { quoteId: quote.id, quoteNumber: quote.quoteNumber, actorEmail: opts.actorEmail },
          },
        });
      } catch (transitionErr) {
        console.error(`[quote-send] failed to transition order ${linkedOrder.reference}`, transitionErr);
      }
    }

    if (needsJuradoAlert(quote, jurado)) {
      await alertJuradoPending({ quoteId: quote.id, quoteNumber: quote.quoteNumber, jurado, orderIds: linkedOrders.map((o) => o.id), baseUrl });
    }

    return { pdfUrl, payUrl, whatsappText: whatsappBody, emailSent: doSendEmail };
  } catch (err) {
    await prisma.quote
      .updateMany({ where: { id: quote.id, sendingAt: claimedAt }, data: { sendingAt: null } })
      .catch((e) => console.error(`[quote-send] ${quote.quoteNumber}: no se pudo soltar el candado`, e));
    throw err;
  }
}

// Par sin francés enviado sin nombre o sin nº de jurado: el cliente no ve el nº, así que el staff
// tiene que completarlo en el colaborador. Nunca frena el envío.
async function alertJuradoPending(o: { quoteId: string; quoteNumber: string; jurado: QuoteJurado; orderIds: string[]; baseUrl: string }) {
  const falta = o.jurado.name ? `falta el nº de jurado de ${o.jurado.name}` : "no consta qué jurado lo firma";
  const lines = [
    `El presupuesto ${o.quoteNumber} ha salido al cliente sin nº de jurado: ${falta}.`,
    "Carga el nº (swornNumber) en la ficha del colaborador o pídeselo a lavori. NO rellenes el campo Traductor del presupuesto: lo marca como traductor externo y el pago no abre encargo en lavori.",
    `Presupuesto: ${abs(hrefPresupuesto(o.quoteId), o.baseUrl)}`,
  ];
  await Promise.all([
    ...o.orderIds.map((orderId) =>
      prisma.orderEvent
        .create({ data: { orderId, type: "quote.jurado_pendiente", message: lines[0], payload: { quoteId: o.quoteId, name: o.jurado.name, maec: o.jurado.maec } } })
        .catch((err) => console.error("[quote-send] evento jurado pendiente", err))
    ),
    sendMail({
      to: process.env.ADMIN_EMAIL || "info@traduccionesjuradas.net",
      subject: `⚠ ${o.quoteNumber}: presupuesto enviado sin nº de jurado`,
      text: lines.join("\n"),
      html: lines.map((l) => `<p>${l}</p>`).join(""),
    }).catch((err) => console.error("[quote-send] aviso jurado pendiente", err)),
  ]);
}

/** Primer envío de un borrador del motor: guarda en el caso lo propuesto frente a lo enviado. */
async function registrarPropuestoVsEnviado(quote: QuoteForPdf, actor: string): Promise<void> {
  const lote = await prisma.lecturaLote.findFirst({ where: { quoteId: quote.id }, select: { id: true, linesJson: true }, orderBy: { createdAt: "desc" } });
  const propuesto = (lote?.linesJson as { payload?: QuotePayload } | QuotePayload | null) ?? null;
  const lineas = propuesto && "lines" in propuesto ? propuesto.lines : propuesto && "payload" in propuesto ? propuesto.payload?.lines : null;
  if (!lote || !lineas?.length) return;
  const c = compararPropuesta(
    lineas.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: Number(l.unitPrice), supplierUnitCost: Number(l.supplierUnitCost ?? 0), sourceFileUrl: l.sourceFileUrl, pageStart: l.pageStart, docKind: l.docKind, priceSource: l.priceSource, verify: l.verify })),
    quote.lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unitPrice: decimalToNumber(l.unitPrice), supplierUnitCost: decimalToNumber(l.supplierUnitCost), sourceFileUrl: l.sourceFileUrl, pageStart: l.pageStart }))
  );
  await prisma.casoEvento.create({
    data: { casoId: quote.casoId, tipo: "propuesto_vs_enviado", dedupeKey: quote.id, actor: "system:quote-send", payload: { quoteId: quote.id, quoteNumber: quote.quoteNumber, loteId: lote.id, par: `${quote.sourceLang}>${quote.targetLang}`.toUpperCase(), customerId: quote.customerId, enviadoPor: actor, ...c } as any },
  });
}
