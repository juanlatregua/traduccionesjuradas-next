import { prisma } from "@/lib/prisma";
import { startReading } from "@/lib/lectura-constructor/run.ts";
import { lecturaStore, startDeps } from "@/lib/lectura-constructor/server.ts";
import type { QuotePayload } from "@/lib/lectura-constructor/lines.ts";
import type { SendDecisionLike } from "@/lib/agente-bandeja-math";
import type { Borrador, Lectura, PedidoResultado, PresupuestarDeps, Tarifario } from "./presupuestar.ts";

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
  /** Hojas de cada documento del par: el total decide el plazo FR (3-4 h / antes de las 13:00 / 1 día hábil). */
  docPages?: number[] | null;
}): Promise<BorradorDelPar | { error: string } | { skip: string }> {
  const frEs = o.payload.sourceLang === "fr" && o.payload.targetLang === "es";
  const t = frEs ? null : o.tarifario;
  if (!frEs && !t) return { error: `${o.payload.sourceLang}>${o.payload.targetLang}: sin tarifa aprobada en todas las líneas` };
  const { createAutoQuote, miembroDisponible } = await import("@/lib/learned-rates");
  if (t) {
    const disp = await miembroDisponible(o.payload.sourceLang === "es" ? o.payload.targetLang : o.payload.sourceLang, t);
    if (!disp.ok) return { error: disp.reason };
  }
  const { FR_TRANSLATOR } = await import("@/lib/agente-bandeja-math");
  const { frDeliveryTerm, frPlazoHorasOn } = await import("@/lib/plazo-presupuesto");
  const { getHolidaySetFromEnv } = await import("@/lib/eta");
  const frTerm = frDeliveryTerm(new Date(), { docPages: o.docPages ?? null, holidays: getHolidaySetFromEnv(), horas: frPlazoHorasOn(process.env.FR_PLAZO_HORAS) });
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
        sourceFileUrl: l.sourceFileUrl, pageStart: l.pageStart, pageEnd: l.pageEnd, docKind: l.docKind, verifyReasons: l.verify ?? [],
      })),
      deliveryTerm: t ? t.deliveryTerm : frTerm,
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

/** Solicitud de precio a lavori para un par sin tarifa: carril por defecto, a ciegas (sin cifra ni especificaciones).
 * Una viva del mismo cliente y par (findLiveSiblingLeadRequest) o del caso (hilo F3b, en sendLeadPriceRequest) se reutiliza. */
export async function pedirPrecioSinTarifa(o: {
  casoId: string | null | undefined;
  docs: { url: string; name: string; hash: string | null }[];
  sourceLang: string;
  targetLang: string;
  words: number | null;
  expedienteRef: string;
  contacto: { email: string | null; phone: string | null; name: string | null };
  createdBy: string;
}): Promise<PedidoResultado> {
  const { findLiveSiblingLeadRequest, sendLeadPriceRequest } = await import("@/lib/lavori-lead");
  const par = `${o.sourceLang}>${o.targetLang}`.toUpperCase();
  const viva = await findLiveSiblingLeadRequest({ email: o.contacto.email, phone: o.contacto.phone, par }).catch(() => null);
  if (viva) return { ok: true, ref: viva.request.ref, nombres: viva.request.miembroNombre ? [viva.request.miembroNombre] : [], repetido: true };
  const r = await sendLeadPriceRequest({
    docs: o.docs,
    sourceLang: o.sourceLang,
    targetLang: o.targetLang,
    words: o.words,
    expedienteRef: o.expedienteRef,
    customerHint: [o.contacto.name, o.contacto.email, o.contacto.phone].filter(Boolean).join(" · ") || null,
    createdBy: o.createdBy,
    contacto: { email: o.contacto.email, phone: o.contacto.phone, nombre: o.contacto.name },
    ...(o.casoId ? { casoId: o.casoId } : {}),
  }).catch((err) => ({ ok: false as const, status: 502 as const, error: String(err?.message || err) }));
  return r.ok ? { ok: true, ref: r.ref, nombres: r.nombres, repetido: r.repetido } : { ok: false, error: r.error };
}

/** Alarma a Juan por los dos transportes (email + SMS); el rastro en consola va antes del envío. */
export async function alarmaStaff(texto: string, contexto: string): Promise<void> {
  console.error(`[${contexto}]`, texto);
  const { sendMail } = await import("@/lib/azure-mail");
  const { sendStaffAlertSMS } = await import("@/lib/sms");
  await Promise.all([
    sendMail({ to: process.env.ADMIN_EMAIL || "hola@traduccionesjuradas.net", subject: `⚠ Sin solicitud a lavori ni acuse — ${texto.slice(0, 120)}`, html: `<p>${texto.replace(/</g, "&lt;")}</p>` }).catch((err) => console.error(`[${contexto}] email staff falló`, err)),
    sendStaffAlertSMS(texto.slice(0, 300), contexto).catch((err) => console.error(`[${contexto}] SMS staff falló`, err)),
  ]);
}

export const presupuestarDeps: PresupuestarDeps = {
  leer: async (input) => {
    const r = await startReading(
      { ...startDeps, listFiles: async () => input.archivos },
      { source: { casoId: input.casoId, sessionKey: input.sessionKey, quoteId: null }, targetLang: input.destinoDeclarado ?? null, sourceLang: null, notes: input.notas, clientLang: input.locale, reread: false, by: ACTOR, receivedAt: input.receivedAt }
    );
    if (r.kind === "no_files") return { ok: false, motivo: "sin archivos que leer" };
    if (r.kind === "busy") return { ok: false, motivo: `lectura ocupada: ${r.reasonEs}` };
    if (r.kind === "in_progress") return { ok: false, motivo: "otra lectura del mismo lote está en marcha" };
    const lectura = await lecturaStore.get(r.loteId);
    if (!lectura) return { ok: false, motivo: "lote no encontrado tras leer" };
    if (lectura.lote.quoteId) return { ok: false, motivo: "el lote ya tiene presupuesto" };
    return { ok: true, lectura };
  },
  borrador: (input, payload, tarifario, opts) =>
    borradorDelPar({ casoId: input.casoId, payload, expedienteRef: input.expedienteRef, contacto: input.contacto, locale: input.locale, autoPricedBy: input.origen, adminCreatedBy: ACTOR, tarifario, docPages: opts?.docPages ?? null }),
  tarifa: async (clave) => {
    const { findApprovedRate } = await import("@/lib/learned-rates");
    return findApprovedRate(clave);
  },
  enlazar: (lectura, b, payload) => enlazarLote(lectura, ACTOR, payload, b.quoteId),
  tarifasCliente: async (input) => {
    const { customerRatesFor } = await import("@/lib/customer-rates");
    return customerRatesFor({ casoId: input.casoId, email: input.contacto.email });
  },
  aviso: async (texto) => {
    const { sendStaffAlertSMS } = await import("@/lib/sms");
    await sendStaffAlertSMS(texto.slice(0, 300), "presupuestar_caso").catch((err) => console.error("[presupuestar] SMS staff falló", err));
  },
  riesgo: async (urls) => {
    const { motivosDeRiesgo } = await import("@/lib/ai/price-risk");
    const rows = urls.length ? await prisma.documentAnalysis.findMany({ where: { fileUrl: { in: urls } }, select: { fileUrl: true, fileName: true, analysisJson: true } }) : [];
    const out = new Map<string, string>();
    for (const r of rows) {
      const m = motivosDeRiesgo(r.analysisJson, r.fileName);
      if (m.length) out.set(r.fileUrl, m.join(", "));
    }
    return out;
  },
  pedirPrecio: (input, pedido) =>
    pedirPrecioSinTarifa({
      casoId: input.casoId,
      docs: pedido.docs,
      sourceLang: pedido.sourceLang,
      targetLang: pedido.targetLang,
      words: pedido.words,
      expedienteRef: input.expedienteRef,
      contacto: input.contacto,
      createdBy: `caso-${input.origen}`,
    }),
  alarma: (texto) => alarmaStaff(texto, "presupuestar_sin_solicitud"),
  muestras: async (b, muestras) => {
    const { muestrasAutoQuote } = await import("@/lib/learned-rates");
    await muestrasAutoQuote(
      muestras.map((m) => ({ lang: m.clave.lang, direction: m.clave.direction, words: m.clave.words, pages: m.clave.pages, rate: m.precio.rate, clientCents: m.precio.clientCents, costCents: m.precio.costCents })),
      b
    );
  },
};

export async function rastroSombra(casoId: string, clave: string, payload: Record<string, unknown>, origen: "bandeja" | "puerta" = "bandeja"): Promise<void> {
  const [actor, prefijo] = origen === "puerta" ? ["system:puerta", "puerta"] : ["system:agente-bandeja", "inbound"];
  await prisma.casoEvento
    .create({ data: { casoId, tipo: `${origen}_sombra`, actor, dedupeKey: `${prefijo}:${clave}`, payload: payload as never } })
    .catch((err) => console.error("[presupuestar] evento sombra falló", err));
}
