// Mensaje de la bandeja (email o WhatsApp) → presupuesto: registra los adjuntos como
// expediente exp:REF dentro del caso (un WhatsApp, con las fotos de su ráfaga) y devuelve
// la ficha del caso, donde el constructor nuevo los lee, separa y pone precio.
// Sin adjuntos útiles: constructor manual prerrellenado con el cliente.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hrefMontarDeBandeja } from "@/lib/staff-links";
import { fichaPresupuestoOn, lecturaConstructorOn } from "@/lib/lectura-constructor/flag.ts";
import { requireStaffAccess } from "@/lib/staff-auth";
import { buildExpedientesDe, hermanosDeRafaga } from "@/lib/inbox";

export const runtime = "nodejs";
export const maxDuration = 60;

type Params = { params: { id: string } };

export async function POST(req: Request, { params }: Params) {
  const access = await requireStaffAccess(req);
  if (!access.ok) {
    return NextResponse.json({ ok: false, error: access.error }, { status: 403 });
  }
  try {
    const inbound = await prisma.inboundEmail.findUnique({
      where: { id: params.id },
      select: { id: true, graphId: true, channel: true, fromEmail: true, fromName: true, fromPhone: true, mediaJson: true, receivedAt: true },
    });
    if (!inbound) {
      return NextResponse.json({ ok: false, error: "Email no encontrado." }, { status: 404 });
    }
    const { casoId, ...result } = await buildExpedientesDe([inbound, ...(await hermanosDeRafaga(inbound))]);
    const builder = new URL(
      hrefMontarDeBandeja({ inbox: inbound.id, exp: result.ref, casoId, fichaOn: fichaPresupuestoOn(), lecturaOn: lecturaConstructorOn() }),
      "http://local"
    );
    if (!result.ref) {
      if (inbound.fromName) builder.searchParams.set("customerName", inbound.fromName);
      builder.searchParams.set("customerEmail", inbound.fromEmail);
      if (inbound.fromPhone) builder.searchParams.set("customerPhone", inbound.fromPhone);
    }
    return NextResponse.json({
      ok: true,
      ...result,
      url: `${builder.pathname}${builder.search}${builder.hash}`,
    });
  } catch (err: any) {
    console.error("[inbox:expediente] error", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "No se pudieron traer los adjuntos del email." },
      { status: 500 }
    );
  }
}
