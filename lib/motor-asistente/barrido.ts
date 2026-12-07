import { prisma } from "@/lib/prisma";
import { ACTIVA_MS } from "./cupos.ts";

export type Estado = "en_cola" | "leyendo" | "listo" | "error";
export const ACTIVAS: Estado[] = ["en_cola", "leyendo"];

/** Cron sweep: results past their hour are wiped; readings cut off mid-way become errors (they never count nor bill). */
export async function barrerAsistente(now = new Date()): Promise<{ borrados: number; interrumpidas: number }> {
  const borrados = await prisma.asistenteLectura.updateMany({ where: { expiresAt: { lte: now }, resultadoCifrado: { not: null } }, data: { resultadoCifrado: null } });
  const interrumpidas = await prisma.asistenteLectura.updateMany({
    where: { estado: { in: ACTIVAS }, createdAt: { lt: new Date(now.getTime() - ACTIVA_MS) } },
    data: { estado: "error", error: "interrumpida" },
  });
  return { borrados: borrados.count, interrumpidas: interrumpidas.count };
}
