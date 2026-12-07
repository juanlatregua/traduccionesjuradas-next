import { prisma } from "@/lib/prisma";
import { ACTIVA_MS } from "./cupos.ts";
import { totalesPorMes } from "./uso.ts";

export type Estado = "en_cola" | "leyendo" | "listo" | "error";
export const ACTIVAS: Estado[] = ["en_cola", "leyendo"];

/** Cron sweep: results past their hour are wiped; readings cut off mid-way become errors (they never count nor bill). */
export const RETENCION_USO_DIAS = 90;

export async function barrerAsistente(now = new Date()): Promise<{ borrados: number; interrumpidas: number; filasUsoBorradas: number }> {
  const borrados = await prisma.asistenteLectura.updateMany({ where: { expiresAt: { lte: now }, resultadoCifrado: { not: null } }, data: { resultadoCifrado: null } });
  const interrumpidas = await prisma.asistenteLectura.updateMany({
    where: { estado: { in: ACTIVAS }, createdAt: { lt: new Date(now.getTime() - ACTIVA_MS) } },
    data: { estado: "error", error: "interrumpida" },
  });
  return { borrados: borrados.count, interrumpidas: interrumpidas.count, filasUsoBorradas: await agregarUsoViejo(now) };
}

async function agregarUsoViejo(now: Date): Promise<number> {
  const limite = new Date(now.getTime() - RETENCION_USO_DIAS * 86_400_000);
  return prisma.$transaction(async (tx) => {
    const filas = await tx.asistenteLectura.findMany({ where: { createdAt: { lt: limite } }, select: { id: true, createdAt: true, estado: true, costCents: true, ms: true }, take: 5000 });
    if (!filas.length) return 0;
    for (const t of totalesPorMes(filas)) {
      await tx.asistenteUsoMensual.upsert({
        where: { mes: t.mes },
        create: { ...t, ms: BigInt(t.ms) },
        update: { lecturas: { increment: t.lecturas }, errores: { increment: t.errores }, costCents: { increment: t.costCents }, ms: { increment: BigInt(t.ms) } },
      });
    }
    await tx.asistenteLectura.deleteMany({ where: { id: { in: filas.map((f) => f.id) } } });
    return filas.length;
  }, { timeout: 30_000 });
}
