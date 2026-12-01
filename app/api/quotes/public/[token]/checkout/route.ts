import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { decimalToNumber, isQuotePayableStatus, moneyToCents, normalizeQuoteStatus } from "@/lib/quotes";
import { createQuoteStripeCheckoutSession } from "@/lib/quote-stripe";
import { FROZEN_PAYMENT_ERROR, isPaymentFrozen } from "@/lib/precio-tras-envio-math";
import { releaseReferralForQuote } from "@/lib/referral";

export const runtime = "nodejs";

type Params = {
  params: {
    token: string;
  };
};

function hasValidStripeSecret() {
  const key = String(process.env.STRIPE_SECRET_KEY || "").trim();
  return /^sk_(test|live)_/.test(key);
}

export async function POST(req: Request, { params }: Params) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit({
    key: `quote-checkout:${params.token}:${ip}`,
    limit: 20,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "Demasiados intentos de pago. Espera unos minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const quote = await prisma.quote.findUnique({
      where: { publicToken: params.token },
      select: {
        id: true,
        quoteNumber: true,
        status: true,
        validUntil: true,
        total: true,
        customerEmail: true,
        deliveryType: true,
        deliveryTerm: true,
        pdfLang: true,
        sourceLang: true,
        targetLang: true,
        paidAt: true,
        balanceAmount: true,
        balancePaidAt: true,
        paymentFrozenAt: true,
      },
    });
    if (!quote) {
      return NextResponse.json({ ok: false, error: "Presupuesto no encontrado." }, { status: 404 });
    }
    // Pago congelado (la cifra del jurado deja pérdida) mientras no esté cobrado; el segundo
    // plazo de un presupuesto ya cobrado no se bloquea.
    if (isPaymentFrozen(quote)) {
      return NextResponse.json({ ok: false, frozen: true, error: FROZEN_PAYMENT_ERROR }, { status: 409 });
    }

    // Segundo plazo: solo con el primero cobrado; no caduca con la validez del presupuesto.
    if (new URL(req.url).searchParams.get("plazo") === "resto") {
      const balanceCents = moneyToCents(decimalToNumber(quote.balanceAmount));
      if (!quote.paidAt || balanceCents < 50) {
        return NextResponse.json({ ok: false, error: "No hay ningún pago pendiente." }, { status: 400 });
      }
      if (quote.balancePaidAt) {
        return NextResponse.json({ ok: false, error: "Este pago ya está hecho." }, { status: 400 });
      }
      if (!hasValidStripeSecret()) {
        return NextResponse.json(
          { ok: false, error: "Pago con tarjeta temporalmente no disponible. Contacta con soporte para finalizar el pago." },
          { status: 503 }
        );
      }
      const session = await createQuoteStripeCheckoutSession({
        quoteId: quote.id,
        quoteNumber: quote.quoteNumber,
        quoteToken: params.token,
        totalCents: balanceCents,
        customerEmail: quote.customerEmail,
        deliveryType: quote.deliveryType,
        deliveryTerm: quote.deliveryTerm,
        pdfLang: quote.pdfLang,
        sourceLang: quote.sourceLang,
        targetLang: quote.targetLang,
        paymentKind: "balance",
      });
      return NextResponse.json({ ok: true, url: session.url, sessionId: session.id });
    }

    if (quote.validUntil < new Date()) {
      await prisma.quote.update({
        where: { id: quote.id },
        data: { status: "EXPIRED" },
      });
      await releaseReferralForQuote(quote.id, "caducado");
      return NextResponse.json({ ok: false, error: "Este presupuesto ha expirado." }, { status: 400 });
    }

    const status = normalizeQuoteStatus(quote.status);
    if (status === "PAID") {
      return NextResponse.json({ ok: false, error: "Este presupuesto ya está pagado." }, { status: 400 });
    }
    if (!isQuotePayableStatus(status)) {
      return NextResponse.json(
        { ok: false, error: `No se puede pagar en estado ${status}.` },
        { status: 400 }
      );
    }

    const totalCents = moneyToCents(decimalToNumber(quote.total));
    if (totalCents < 50) {
      return NextResponse.json({ ok: false, error: "Importe inválido para pago." }, { status: 400 });
    }

    if (!hasValidStripeSecret()) {
      return NextResponse.json(
        {
          ok: false,
          error: "Pago con tarjeta temporalmente no disponible. Contacta con soporte para finalizar el pago.",
        },
        { status: 503 }
      );
    }

    const session = await createQuoteStripeCheckoutSession({
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      quoteToken: params.token,
      totalCents,
      customerEmail: quote.customerEmail,
      deliveryType: quote.deliveryType,
      deliveryTerm: quote.deliveryTerm,
      pdfLang: quote.pdfLang,
      sourceLang: quote.sourceLang,
      targetLang: quote.targetLang,
    });

    if (status === "SENT" || status === "OPENED") {
      await prisma.quote.update({
        where: { id: quote.id },
        data: {
          status: "ACCEPTED",
        },
      });
    }

    return NextResponse.json({
      ok: true,
      url: session.url,
      sessionId: session.id,
    });
  } catch (err: any) {
    console.error("[quotes:public-checkout] error", err);
    const msg = String(err?.message || "");
    const stripeConfigError =
      msg.includes("STRIPE_SECRET_KEY") ||
      msg.toLowerCase().includes("invalid api key") ||
      msg.toLowerCase().includes("no such api key");
    if (stripeConfigError) {
      return NextResponse.json(
        {
          ok: false,
          error: "Pago con tarjeta temporalmente no disponible. Contacta con soporte para finalizar el pago.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { ok: false, error: "No se pudo iniciar el pago." },
      { status: 500 }
    );
  }
}
