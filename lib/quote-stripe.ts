import Stripe from "stripe";
import { getStripe, checkoutBranding } from "@/lib/stripe";
import { quoteCheckoutCopy } from "@/lib/quote-checkout-copy";

function getQuoteWebhookSecret() {
  return process.env.STRIPE_QUOTES_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET || "";
}

export function verifyQuoteStripeWebhookSignature(payload: string | Buffer, signature: string) {
  const secret = getQuoteWebhookSecret();
  if (!secret) throw new Error("STRIPE_QUOTES_WEBHOOK_SECRET no configurado.");
  const stripe = getStripe();
  return stripe.webhooks.constructEvent(payload, signature, secret);
}

export async function createQuoteStripeCheckoutSession(params: {
  quoteId: string;
  quoteNumber: string;
  quoteToken: string;
  totalCents: number;
  customerEmail: string;
  deliveryType: "DIGITAL_PDF" | "PAPER_SHIP";
  paymentKind?: "balance";
  pdfLang?: string | null;
  sourceLang?: string | null;
  targetLang?: string | null;
  deliveryTerm?: string | null;
}) {
  const stripe = getStripe();
  const baseUrl = (process.env.NEXTAUTH_URL || "https://www.traduccionesjuradas.net").replace(/\/$/, "");
  const quoteUrl = `${baseUrl}/q/${params.quoteToken}`;

  const copy = quoteCheckoutCopy(params);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    locale: copy.locale,
    customer_email: params.customerEmail || undefined,
    line_items: [
      {
        price_data: {
          currency: "eur",
          unit_amount: params.totalCents,
          product_data: { name: copy.name, description: copy.description },
        },
        quantity: 1,
      },
    ],
    custom_text: { submit: { message: copy.submit } },
    payment_intent_data: { description: `TraduccionesJuradas.net · ${copy.name}` },
    branding_settings: checkoutBranding(),
    metadata: {
      quoteId: params.quoteId,
      quoteNumber: params.quoteNumber,
      quoteToken: params.quoteToken,
      deliveryType: params.deliveryType,
      ...(params.paymentKind ? { paymentKind: params.paymentKind } : {}),
    },
    success_url: `${quoteUrl}?paid=1`,
    cancel_url: `${quoteUrl}?canceled=1`,
  });

  return session;
}

export function getStripeIntentIdFromEvent(event: Stripe.Event) {
  if (event.type === "checkout.session.completed") {
    const obj = event.data.object as Stripe.Checkout.Session;
    const id = obj.payment_intent;
    return typeof id === "string" ? id : id?.id || null;
  }
  if (event.type === "payment_intent.succeeded") {
    const obj = event.data.object as Stripe.PaymentIntent;
    return obj.id || null;
  }
  return null;
}
