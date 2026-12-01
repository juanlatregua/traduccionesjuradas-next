import { NextResponse } from "next/server";
import { resolveQuoteJurado } from "@/lib/quote-jurado-server";
import { prisma } from "@/lib/prisma";
import { requireStaffAccess } from "@/lib/staff-auth";
import {
  buildPayLinkEmail,
  buildReminderEmail,
  buildPaidDigitalEmail,
  buildPaidPaperEmail,
  payLinkDecorFromQuote,
  renderPayLinkEmailHtml,
} from "@/lib/quote-messages";
import { previewQuoteEmail } from "@/lib/quote-email";
import { calculateEtaDate } from "@/lib/quotes";

export const runtime = "nodejs";

type Params = {
  params: {
    id: string;
  };
};

export async function GET(req: Request, { params }: Params) {
  const access = await requireStaffAccess(req);
  if (!access.ok) {
    return NextResponse.json({ ok: false, error: access.error }, { status: 403 });
  }

  const quote = await prisma.quote.findUnique({
    where: { id: params.id },
    select: {
      id: true,
      quoteNumber: true,
      customerName: true,
      publicToken: true,
      sentAt: true,
      deliveryType: true,
      translatorName: true,
      translatorMaec: true,
      lavoriMiembroNombre: true,
      paymentMethods: true,
      pdfLang: true,
      total: true,
      balanceAmount: true,
      notesLegal: true,
      sourceLang: true,
      targetLang: true,
      deliveryTerm: true,
      vatRate: true,
      vatAmount: true,
      discountAmount: true,
      shippingAmount: true,
      lines: { orderBy: { createdAt: "asc" }, select: { description: true, lineTotal: true } },
    },
  });
  if (!quote) {
    return NextResponse.json({ ok: false, error: "Presupuesto no encontrado." }, { status: 404 });
  }

  const url = new URL(req.url);
  const template = String(url.searchParams.get("template") || "PAY_LINK").toUpperCase();
  const baseUrl = (process.env.NEXTAUTH_URL || "https://www.traduccionesjuradas.net").replace(/\/$/, "");
  const payUrl = `${baseUrl}/q/${quote.publicToken}`;
  const name = quote.customerName || "cliente";

  let subject = "";
  let body = "";
  let html: string | undefined;

  if (template === "REMINDER") {
    const msg = buildReminderEmail({
      name,
      quoteNumber: quote.quoteNumber,
      sentDate: quote.sentAt || new Date(),
      payUrl,
    });
    subject = msg.subject;
    body = msg.body;
  } else if (template === "PAID_CONFIRMATION") {
    const etaDate = calculateEtaDate({
      deliveryType: quote.deliveryType,
    });
    const msg =
      quote.deliveryType === "PAPER_SHIP"
        ? buildPaidPaperEmail({ name, etaDate, quoteNumber: quote.quoteNumber, trackUrl: payUrl, lang: quote.pdfLang })
        : buildPaidDigitalEmail({ name, etaDate, quoteNumber: quote.quoteNumber, trackUrl: payUrl, lang: quote.pdfLang });
    subject = msg.subject;
    body = msg.body;
  } else {
    const plazoMatch = quote.notesLegal?.match(/Plazo de entrega:\s*([^.]+)/);
    const jurado = await resolveQuoteJurado(quote);
    const msg = buildPayLinkEmail({
      name,
      payUrl,
      lang: quote.pdfLang,
      totalEur: Number(quote.total),
      balanceEur: Number(quote.balanceAmount ?? 0),
      sourceLang: quote.sourceLang,
      targetLang: quote.targetLang,
      deliveryTerm: quote.deliveryTerm || (plazoMatch ? plazoMatch[1].trim() : null),
      deliveryType: quote.deliveryType,
      vatExempt: Number(quote.vatRate) <= 0,
      translatorName: jurado.name,
      translatorMaec: jurado.maec,
    });
    subject = msg.subject;
    body = msg.body;
    html = renderPayLinkEmailHtml(body, payLinkDecorFromQuote(quote));
  }

  const preview = previewQuoteEmail({ subject, body, html });
  return NextResponse.json({
    ok: true,
    template,
    preview,
  });
}
