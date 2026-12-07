import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAccess } from "@/lib/staff-auth";

export const runtime = "nodejs";

type Params = { params: { id: string; lineId: string } };

// Botón «Verificado» de una línea marcada: una persona ha comprobado la duda (partición…) y la marca se quita.
// Queda rastro en el caso (quién y qué motivos): base del aprendizaje.
export async function POST(req: Request, { params }: Params) {
  const access = await requireStaffAccess(req);
  if (!access.ok) return NextResponse.json({ ok: false, error: access.error }, { status: 403 });

  const line = await prisma.quoteLine.findFirst({
    where: { id: params.lineId, quoteId: params.id },
    select: { id: true, description: true, docKind: true, verifyReasons: true, quote: { select: { casoId: true, quoteNumber: true } } },
  });
  if (!line) return NextResponse.json({ ok: false, error: "Línea no encontrada: recarga el presupuesto." }, { status: 404 });
  if (line.verifyReasons.length === 0) return NextResponse.json({ ok: true, already: true });

  await prisma.quoteLine.update({ where: { id: line.id }, data: { verifyReasons: [] } });
  if (line.quote.casoId) {
    await prisma.casoEvento
      .create({
        data: {
          casoId: line.quote.casoId,
          tipo: "linea_verificada",
          dedupeKey: line.id,
          actor: access.email,
          payload: { quoteId: params.id, quoteNumber: line.quote.quoteNumber, lineId: line.id, descripcion: line.description, docKind: line.docKind, motivos: line.verifyReasons },
        },
      })
      .catch((err) => console.error("[quotes:verify-line] rastro", err));
  }
  return NextResponse.json({ ok: true });
}
