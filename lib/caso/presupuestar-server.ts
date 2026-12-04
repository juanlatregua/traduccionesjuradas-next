import { prisma } from "@/lib/prisma";
import { startReading } from "@/lib/lectura-constructor/run.ts";
import { lecturaStore, startDeps } from "@/lib/lectura-constructor/server.ts";
import type { QuotePayload } from "@/lib/lectura-constructor/lines.ts";
import type { SendDecisionLike } from "@/lib/agente-bandeja-math";
import type { Borrador, Lectura, PresupuestarDeps, Tarifario } from "./presupuestar.ts";

export type BorradorDelPar = Borrador & { decision: SendDecisionLike };

/** Único alta de borrador desde una lectura: candado del hilo (caso|par) + 1 vivo por caso y par, como app/api/quotes.
 * fr>es con la tarifa de Juan; el resto solo con el tarifario aprendido (jurado, plazo y margen de autoQuoteFromPuertaSession). */
export async function borradorDelPar(o: {
  casoId: string | null;
  payload: QuotePayload;
  expedienteRef: string;
  contacto: { email: string | null; phone: string | null; name: string | null };
  locale: "es" | "fr" | "en";
  autoPricedBy: string;
  adminCreatedBy: string;
  tarifario?: Tarifario | null;
}): Promise<BorradorDelPar | { error: string } | { skip: string }> {
  const frEs = o.payload.sourceLang === "fr" && o.payload.targetLang === "es";
  const t = frEs ? null : o.tarifario;
  if (!frEs && !t) return { error: `${o.payload.sourceLang}>${o.payload.targetLang}: sin tarifa aprobada en todas las líneas` };
  const { createAutoQuote, miembroDisponible } = await import("@/lib/learned-rates");
  if (t) {
    const disp = await miembroDisponible(o.payload.sourceLang === "es" ? o.payload.targetLang : o.payload.sourceLang, t);
    if (!disp.ok) return { error: disp.reason };
  }
  const { FR_DELIVERY_TERM, FR_TRANSLATOR } = await import("@/lib/agente-bandeja-math");
  const { evaluateCapped } = await import("@/lib/quote-fr");
  const { presupuestoVivoDelCaso } = await import("@/lib/caso/hilo-db");
  const par = `${o.payload.sourceLang}>${o.payload.targetLang}`.toUpperCase();
  // La transacción solo sostiene el candado.
  return prisma.$transaction(async (tx) => {
    if (o.casoId) {
      const [candado] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('hilo'), hashtext(${`${o.casoId}|${par}`})) AS ok`;
      if (!candado?.ok) return { skip: "otro presupuesto se está creando en este caso" };
      const vivo = await presupuestoVivoDelCaso(o.casoId, par, tx);
      if (vivo) return { skip: `el caso ya tiene el presupuesto ${vivo.quoteNumber}` };
    }
    const q = await createAutoQuote({
      lines: o.payload.lines.map((l) => ({
        description: l.description, quantity: l.quantity, unitPrice: Number(l.unitPrice), supplierUnitCost: Number(l.supplierUnitCost ?? 0),
        sourceFileUrl: l.sourceFileUrl, pageStart: l.pageStart, pageEnd: l.pageEnd, docKind: l.docKind,
      })),
      deliveryTerm: t ? t.deliveryTerm : FR_DELIVERY_TERM,
      sourceLang: o.payload.sourceLang,
      targetLang: o.payload.targetLang,
      marginPct: t ? t.marginPct : 0,
      autoPricedBy: o.autoPricedBy,
      adminCreatedBy: o.adminCreatedBy,
      channelPriceSource: t ? "learned-rate" : "fr-tarifa",
      miembro: t ? { id: t.miembroId, nombre: t.miembroNombre } : { id: null, nombre: null },
      ...(t ? {} : { translator: FR_TRANSLATOR }),
      expedienteRef: o.expedienteRef,
      contacto: o.contacto,
      locale: o.locale,
      send: false,
      casoId: o.casoId,
    });
    if (!q.ok) return { error: q.reason };
    const ev = await evaluateCapped(q.quoteId, !t);
    if (!ev.quote) return { error: "presupuesto no disponible tras crearlo" };
    return { quoteId: q.quoteId, quoteNumber: ev.quote.quoteNumber, netEur: ev.netEur, totalEur: ev.totalEur, decision: ev.decision };
  }, { timeout: 30_000, maxWait: 5_000 });
}

/** Confirma el lote y lo ata al presupuesto (lote.quoteId). */
export async function enlazarLote(lectura: Lectura, by: string, payload: QuotePayload, quoteId: string): Promise<void> {
  const ok = await lecturaStore.confirm(lectura.lote.id, by, { payload, quoteId }, lectura.lote.updatedAt);
  if (ok) await lecturaStore.linkQuote(lectura.lote.id, quoteId);
}

const ACTOR = "system:presupuestar-caso";

export const presupuestarDeps: PresupuestarDeps = {
  leer: async (input) => {
    const r = await startReading(
      { ...startDeps, listFiles: async () => input.archivos },
      { source: { casoId: input.casoId, sessionKey: input.sessionKey, quoteId: null }, targetLang: null, sourceLang: null, notes: input.notas, clientLang: input.locale, reread: false, by: ACTOR, receivedAt: input.receivedAt }
    );
    if (r.kind === "no_files") return { ok: false, motivo: "sin archivos que leer" };
    if (r.kind === "busy") return { ok: false, motivo: `lectura ocupada: ${r.reasonEs}` };
    if (r.kind === "in_progress") return { ok: false, motivo: "otra lectura del mismo lote está en marcha" };
    const lectura = await lecturaStore.get(r.loteId);
    if (!lectura) return { ok: false, motivo: "lote no encontrado tras leer" };
    if (lectura.lote.quoteId) return { ok: false, motivo: "el lote ya tiene presupuesto" };
    return { ok: true, lectura };
  },
  borrador: (input, payload, tarifario) =>
    borradorDelPar({ casoId: input.casoId, payload, expedienteRef: input.expedienteRef, contacto: input.contacto, locale: input.locale, autoPricedBy: input.origen, adminCreatedBy: ACTOR, tarifario }),
  tarifa: async (clave) => {
    const { findApprovedRate } = await import("@/lib/learned-rates");
    return findApprovedRate(clave);
  },
  enlazar: (lectura, b, payload) => enlazarLote(lectura, ACTOR, payload, b.quoteId),
  aviso: async (texto) => {
    const { sendStaffAlertSMS } = await import("@/lib/sms");
    await sendStaffAlertSMS(texto.slice(0, 300), "presupuestar_caso").catch((err) => console.error("[presupuestar] SMS staff falló", err));
  },
};

export async function rastroSombra(casoId: string, inboundId: string, payload: Record<string, unknown>): Promise<void> {
  await prisma.casoEvento
    .create({ data: { casoId, tipo: "bandeja_sombra", actor: "system:agente-bandeja", dedupeKey: `inbound:${inboundId}`, payload: payload as never } })
    .catch((err) => console.error("[presupuestar] evento sombra falló", err));
}
