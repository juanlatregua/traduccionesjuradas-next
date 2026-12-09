// «No es cliente» desde la bandeja: archiva, borra sus presupuestos en borrador, cancela
// su caso y lo saca del vigía y del agente. { deshacer: true } quita la marca.
import { NextResponse } from "next/server";
import { requireStaffAccess } from "@/lib/staff-auth";
import { desmarcarNoCliente, marcarNoCliente } from "@/lib/no-cliente";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const access = await requireStaffAccess(req);
  if (!access.ok) return NextResponse.json({ ok: false, error: access.error }, { status: 403 });
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.deshacer === true) return NextResponse.json({ ok: true, quitadas: await desmarcarNoCliente(params.id) });
    return NextResponse.json({ ok: true, ...(await marcarNoCliente(params.id, access.email || "staff")) });
  } catch (err: any) {
    console.error("[inbox:no-cliente] error", err);
    return NextResponse.json({ ok: false, error: err?.message || "No se pudo marcar." }, { status: 500 });
  }
}
