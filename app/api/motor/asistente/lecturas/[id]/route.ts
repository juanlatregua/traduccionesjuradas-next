import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAuth, checkHeaders, esRechazo } from "@/lib/motor-asistente/peticion.ts";
import { consultar } from "@/lib/motor-asistente/server.ts";

export const runtime = "nodejs";
export const preferredRegion = "fra1";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

type Ctx = { params: { id: string } };

function miembroDe(req: Request): string | NextResponse {
  const auth = checkAuth(req.headers.get("authorization"), process.env.MOTOR_ASISTENTE_SECRET);
  if (auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const h = checkHeaders((n) => req.headers.get(n), { idempotencia: false });
  if (esRechazo(h)) return NextResponse.json({ error: h.error }, { status: h.status });
  return h.miembroId;
}

const NO_EXISTE = () => NextResponse.json({ error: "No existe esa lectura." }, { status: 404 });

export async function GET(req: Request, { params }: Ctx) {
  const miembroId = miembroDe(req);
  if (typeof miembroId !== "string") return miembroId;
  const fila = await prisma.asistenteLectura.findFirst({
    where: { id: params.id, miembroId },
    select: { id: true, estado: true, error: true, resultadoCifrado: true, expiresAt: true, createdAt: true },
  });
  if (!fila) return NO_EXISTE();
  const r = await consultar(fila, new Date());
  return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const miembroId = miembroDe(req);
  if (typeof miembroId !== "string") return miembroId;
  const now = new Date();
  const fila = await prisma.asistenteLectura.findFirst({ where: { id: params.id, miembroId }, select: { expiresAt: true } });
  if (!fila) return NO_EXISTE();
  await prisma.asistenteLectura.update({
    where: { id: params.id },
    data: { resultadoCifrado: null, expiresAt: fila.expiresAt < now ? fila.expiresAt : now },
  });
  return new NextResponse(null, { status: 204 });
}
