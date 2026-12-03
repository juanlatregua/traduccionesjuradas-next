// app/api/documents/lookup/route.ts — Consulta de pedido por email + referencia

import { NextResponse } from "next/server";
import { clientVisibleDeliveryFiles } from "@/lib/client-delivery";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { clientFileLink } from "@/lib/file-links";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const ip = getClientIp(req);

  const rl = await checkRateLimit({
    key: `lookup:${ip}`,
    limit: 20,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "Demasiadas consultas. Inténtalo en unos minutos." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const email = searchParams.get("email")?.trim().toLowerCase();
  const reference = searchParams.get("reference")?.trim().toUpperCase();

  if (!email || !reference) {
    return NextResponse.json(
      { ok: false, error: "Email y referencia son obligatorios." },
      { status: 400 }
    );
  }

  // Rate-limit POR EMAIL (no solo por IP, que es falsificable vía x-forwarded-for):
  // corta la enumeración de referencias contra un email conocido, que devolvía
  // metadata + translatedFileUrl (blob público) → descarga masiva de PII por
  // barrido. El cliente legítimo hace 1-2 consultas; 15/hora basta. (audit 25-jun)
  const rlEmail = await checkRateLimit({
    key: `lookup:email:${email}`,
    limit: 15,
    windowMs: 60 * 60 * 1000,
  });
  if (!rlEmail.ok) {
    return NextResponse.json(
      { ok: false, error: "Demasiadas consultas para este email. Inténtalo más tarde." },
      { status: 429 }
    );
  }

  const order = await prisma.order.findFirst({
    where: {
      reference,
      clientEmail: { equals: email, mode: "insensitive" },
    },
    select: {
      reference: true,
      title: true,
      amountCents: true,
      paymentStatus: true,
      deliveryState: true,
      dueDate: true,
      createdAt: true,
      deliveryFilesJson: true,
      finalDeliveryFileUrl: true,
      translatedFileUrl: true,
      finalFilename: true,
      clientInvoice: { select: { status: true, docKind: true, dueDate: true, paidAt: true } },
      monthlyInvoice: { select: { status: true, docKind: true, annulledAt: true } },
      langPair: true,
    },
  });

  if (!order) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "No hemos encontrado un pedido con esa combinación de email y referencia. Comprueba los datos o contacta con nosotros.",
      },
      { status: 404 }
    );
  }

  const firstUrl = clientVisibleDeliveryFiles(order)[0]?.url;
  return NextResponse.json({
    ok: true,
    order: {
      reference: order.reference,
      title: order.title,
      amountCents: order.amountCents,
      paymentStatus: order.paymentStatus,
      deliveryState: order.deliveryState,
      dueDate: order.dueDate?.toISOString() || null,
      createdAt: order.createdAt.toISOString(),
      translatedFileUrl: firstUrl ? clientFileLink(firstUrl, order.reference, { base: "" }) : null,
      langPair: order.langPair,
    },
  });
}
