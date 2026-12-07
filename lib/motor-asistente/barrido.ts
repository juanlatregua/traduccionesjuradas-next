import { prisma } from "@/lib/prisma";
import { ACTIVA_MS } from "./cupos.ts";

export type Estado = "en_cola" | "leyendo" | "listo" | "error";
export const ACTIVAS: Estado[] = ["en_cola", "leyendo"];

/** Cron sweep: results past their hour are wiped; readings cut off mid-way become errors (they never count nor bill). */
export const RETENCION_USO_DIAS = 730;

export async function barrerAsistente(now = new Date()): Promise<{ borrados: number; interrumpidas: number; filasUsoBorradas: number }> {
  const borrados = await prisma.asistenteLectura.updateMany({ where: { expiresAt: { lte: now }, resultadoCifrado: { not: null } }, data: { resultadoCifrado: null } });
  const interrumpidas = await prisma.asistenteLectura.updateMany({
    where: { estado: { in: ACTIVAS }, createdAt: { lt: new Date(now.getTime() - ACTIVA_MS) } },
    data: { estado: "error", error: "interrumpida" },
  });
  const uso = await prisma.asistenteLectura.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - RETENCION_USO_DIAS * 86_400_000) } } });
  return { borrados: borrados.count, interrumpidas: interrumpidas.count, filasUsoBorradas: uso.count };
}
