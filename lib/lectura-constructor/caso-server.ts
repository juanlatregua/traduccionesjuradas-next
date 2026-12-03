import { prisma } from "@/lib/prisma";
import type { QuoteDelHilo } from "../caso/hilo.ts";
import { viewOf, type LoteView } from "./api.ts";
import { loteDelPar, mismoOrigen, paresDelCaso, seccionesPresupuesto, staleFiles, type ParDelCaso } from "./caso.ts";
import { casoPresupuestoOn } from "./flag.ts";
import { fingerprintOf } from "./run.ts";
import { filesOfSource, lecturaStore, regularizationOfSession } from "./server.ts";

export type SeccionCaso = { par: ParDelCaso; vivoId: string | null; view: LoteView | null };
export type PresupuestoCaso = {
  secciones: SeccionCaso[];
  customer: { name: string; email: string; phone: string };
};

/** Null with CASO_PRESUPUESTO off: the ficha stays as it was. */
export async function cargarPresupuestoCaso(
  caso: { id: string; pares: string[]; nombre: string | null; email: string | null; phone9: string | null; quotes: (QuoteDelHilo & { sourceLang: string; targetLang: string })[] },
  entradas: { sourceLang: string | null; targetLang: string | null; targetLangs: string[]; nombre: string | null; email: string | null; phone9: string | null }[],
): Promise<PresupuestoCaso | null> {
  if (!casoPresupuestoOn()) return null;
  const secciones = seccionesPresupuesto(paresDelCaso(caso.pares, entradas), caso.quotes, caso.id);
  const pendientes = secciones.some((s) => !s.vivo);
  const [refs, lotes, contact] = pendientes
    ? await Promise.all([
        filesOfSource({ casoId: caso.id, sessionKey: null, quoteId: null }),
        prisma.lecturaLote.findMany({ where: { casoId: caso.id }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, fingerprint: true, targetLang: true, createdAt: true } }),
        prisma.documentAnalysis.findFirst({
          where: { casoId: caso.id, clientEmail: { not: null } },
          orderBy: { createdAt: "asc" },
          select: { clientName: true, clientEmail: true, clientPhone: true },
        }),
      ])
    : [[], [], null];
  const out: SeccionCaso[] = [];
  const taken = new Set<string>();
  const urls = refs.map((r) => r.url);
  for (const s of secciones) {
    if (s.vivo) {
      out.push({ par: s.par, vivoId: s.vivo.id, view: null });
      continue;
    }
    const fp = refs.length ? fingerprintOf(refs, s.par.targetLang, s.par.sourceLang) : null;
    const found = loteDelPar(lotes, fp, s.par.targetLang, taken);
    const data = found ? await lecturaStore.get(found.lote.id) : null;
    if (!data || (!found!.exact && !mismoOrigen(data.documents, s.par.sourceLang))) {
      out.push({ par: s.par, vivoId: null, view: null });
      continue;
    }
    taken.add(data.lote.id);
    const regularization = await regularizationOfSession(data.lote.sessionKey).catch(() => false);
    const stale = (data.lote.status === "ok" || data.lote.status === "confirmed") && staleFiles(data.files, urls);
    out.push({ par: s.par, vivoId: null, view: viewOf(data, { regularization, stale }) });
  }
  const e = entradas.find((x) => x.email) ?? entradas[0];
  return {
    secciones: out,
    customer: {
      name: contact?.clientName || caso.nombre || e?.nombre || "",
      email: contact?.clientEmail || caso.email || e?.email || "",
      phone: contact?.clientPhone || caso.phone9 || e?.phone9 || "",
    },
  };
}
