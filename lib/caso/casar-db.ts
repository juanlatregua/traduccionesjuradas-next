// lib/caso/casar-db.ts — Casado automático entre canales: carga contactos, decide con
// lib/caso/casar.ts y, si la coincidencia es fuerte, une en el Caso (la única base de identidad:
// lead-sla, la Mesa y el vigía leen la clave «c:<casoId>» del grafo de personas).
// Fail-open e idempotente: lo llama el cron de lead-sla antes de avisar y las entradas de la bandeja.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emailReal, telefono9, telefonosIntermediario } from "@/lib/caso/identidad";
import { normPar } from "@/lib/caso/resolver";
import { bloquearClaves } from "@/lib/caso/resolver-db";
import { cleanSha256 } from "@/lib/vigia-dup-hash";
import { getStaffEmails } from "@/lib/staff-access";
import { abs, hrefBandeja, hrefCaso } from "@/lib/staff-links";
import { VENTANA_CASADO_HORAS, absorbible, reposado, canalDeOrigen, decidirCasado, preguntaCasado, type Canal, type Contacto, type Senal } from "@/lib/caso/casar";
import type { SlaLead } from "@/lib/lead-sla-core";

const ACTOR = "system:casar";

const CASO_SELECT = {
  id: true,
  ref: true,
  estado: true,
  origen: true,
  nombre: true,
  email: true,
  phone9: true,
  pares: true,
  esAgencia: true,
  createdAt: true,
  lastActivityAt: true,
  quotes: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, quoteNumber: true, customerName: true, customerEmail: true, customerPhone: true, sourceLang: true, targetLang: true, sentAt: true, paidAt: true } },
  orders: { select: { reference: true, clientEmail: true, clientPhone: true } },
  priceRequests: { select: { id: true } },
  inbound: { select: { fromEmail: true, fromPhone: true, fromName: true, mediaJson: true, briefJson: true } },
  analyses: { select: { fileHash: true, clientEmail: true, clientPhone: true, sourceLanguage: true, targetLanguage: true } },
} satisfies Prisma.CasoSelect;

type CasoFila = Prisma.CasoGetPayload<{ select: typeof CASO_SELECT }>;
type Suelto = { id: string; channel: string; fromEmail: string; fromPhone: string | null; fromName: string | null; mediaJson: unknown; briefJson: unknown; receivedAt: Date };

const uniq = <T,>(xs: (T | null | undefined | "")[]) => [...new Set(xs.filter((x): x is T => !!x))];
const propios = () => [...getStaffEmails(), process.env.EMAIL_FROM, process.env.ADMIN_EMAIL, process.env.PRESUPUESTO_TO];
const hashesDeMedia = (media: unknown) => (Array.isArray(media) ? media.map((m) => cleanSha256((m as any)?.sha256)) : []);
const parDeBrief = (brief: unknown) => {
  const b = (brief || {}) as { sourceLang?: string; targetLang?: string };
  return b.sourceLang && b.targetLang ? normPar(`${b.sourceLang}>${b.targetLang}`) : "";
};
const par = (s: string | null | undefined, t: string | null | undefined) => (s && t && s !== "unknown" && t !== "unknown" ? normPar(`${s}>${t}`) : "");

function contactoDeCaso(c: CasoFila, vetados: Set<string>): Contacto {
  const enviado = c.quotes.find((q) => q.sentAt || q.paidAt);
  return {
    id: `caso:${c.id}`,
    tipo: "caso",
    canal: canalDeOrigen(c.origen),
    nombre: c.nombre || c.quotes[0]?.customerName || c.inbound.find((m) => m.fromName)?.fromName || null,
    emails: uniq([c.email, ...c.quotes.map((q) => q.customerEmail), ...c.orders.map((o) => o.clientEmail), ...c.analyses.map((a) => a.clientEmail), ...c.inbound.map((m) => m.fromEmail)].map((e) => emailReal(e, propios()))),
    phones: uniq([
      c.phone9,
      ...c.quotes.map((q) => telefono9(q.customerPhone, q.customerEmail)),
      ...c.orders.map((o) => telefono9(o.clientPhone, o.clientEmail)),
      ...c.analyses.map((a) => telefono9(a.clientPhone, a.clientEmail)),
      ...c.inbound.map((m) => telefono9(m.fromPhone, m.fromEmail)),
    ]).filter((p) => !vetados.has(p)),
    hashes: uniq([...c.analyses.map((a) => a.fileHash), ...c.inbound.flatMap((m) => hashesDeMedia(m.mediaJson))]),
    pares: uniq([...c.pares.map(normPar), ...c.quotes.map((q) => par(q.sourceLang, q.targetLang)), ...c.analyses.map((a) => par(a.sourceLanguage, a.targetLanguage)), ...c.inbound.map((m) => parDeBrief(m.briefJson))]),
    desde: c.createdAt,
    hasta: c.lastActivityAt > c.createdAt ? c.lastActivityAt : c.createdAt,
    negocio: c.quotes.length + c.orders.length + c.priceRequests.length > 0,
    agencia: c.esAgencia,
    abierto: c.estado === "ABIERTO" || c.estado === "PERDIDO",
    etiqueta: [enviado?.quoteNumber || c.orders[0]?.reference || c.ref, c.nombre || enviado?.customerName].filter(Boolean).join(" · "),
    href: hrefCaso(c.id),
  };
}

function contactoDeSueltos(ms: Suelto[], vetados: Set<string>): Contacto | null {
  const email = emailReal(ms[0].fromEmail, propios());
  const phones = uniq(ms.map((m) => telefono9(m.fromPhone, m.fromEmail))).filter((p) => !vetados.has(p));
  if (!email && phones.length === 0) return null;
  const at = ms.map((m) => m.receivedAt.getTime());
  return {
    id: `mensajes:${ms[0].fromEmail.toLowerCase()}`,
    tipo: "mensajes",
    canal: ms[0].channel === "WHATSAPP" ? "whatsapp" : "email",
    nombre: ms.find((m) => m.fromName)?.fromName || null,
    emails: uniq([email]),
    phones,
    hashes: uniq(ms.flatMap((m) => hashesDeMedia(m.mediaJson))),
    pares: uniq(ms.map((m) => parDeBrief(m.briefJson))),
    desde: new Date(Math.min(...at)),
    hasta: new Date(Math.max(...at)),
    negocio: false,
    agencia: false,
    abierto: true,
    etiqueta: [ms[0].channel === "WHATSAPP" ? "WhatsApp" : "Email", ms.find((m) => m.fromName)?.fromName, ms[0].fromPhone || email].filter(Boolean).join(" · "),
    href: hrefBandeja(),
  };
}

async function cargar(desde: Date) {
  const [todos, mensajes0] = await Promise.all([
    prisma.caso.findMany({ where: { OR: [{ createdAt: { gte: desde } }, { lastActivityAt: { gte: desde } }] }, orderBy: { createdAt: "asc" }, take: 1000, select: CASO_SELECT }),
    prisma.inboundEmail.findMany({
      where: { casoId: null, receivedAt: { gte: desde }, status: { not: "ARCHIVED" } },
      orderBy: { receivedAt: "asc" },
      take: 1000,
      select: { id: true, channel: true, fromEmail: true, fromPhone: true, fromName: true, mediaJson: true, briefJson: true, receivedAt: true },
    }),
  ]);
  // Pruebas del staff (su email, o su teléfono con otro email): no son clientes, no se casan.
  const staff = new Set(propios().map((e) => String(e || "").trim().toLowerCase()).filter(Boolean));
  const telStaff = new Set([telefono9(process.env.STAFF_PHONE), ...todos.filter((c) => c.email && staff.has(c.email)).map((c) => c.phone9)].filter(Boolean));
  const casos = todos.filter((c) => !(c.email && staff.has(c.email)) && !(c.phone9 && telStaff.has(c.phone9)));
  const sueltos = mensajes0.filter((m) => !staff.has(m.fromEmail.toLowerCase()) && !telStaff.has(telefono9(m.fromPhone, m.fromEmail)));
  const vetados = telefonosIntermediario([
    ...casos.map((c) => ({ email: c.email, phone: c.phone9, nombre: c.nombre })),
    ...casos.flatMap((c) => c.quotes.map((q) => ({ email: q.customerEmail, phone: q.customerPhone, nombre: q.customerName }))),
  ]);
  const porRemitente = new Map<string, Suelto[]>();
  for (const m of sueltos) {
    const k = m.fromEmail.toLowerCase();
    porRemitente.set(k, [...(porRemitente.get(k) || []), { ...m, channel: String(m.channel) }]);
  }
  const mensajes = [...porRemitente.values()].map((ms) => ({ ms, contacto: contactoDeSueltos(ms, vetados) })).filter((x): x is { ms: Suelto[]; contacto: Contacto } => !!x.contacto);
  return { casos, contactos: casos.map((c) => contactoDeCaso(c, vetados)), mensajes };
}

export type ResultadoCasado = {
  accion: "casar" | "dudoso";
  de: string;
  con: string[];
  senales?: Senal[];
  motivo?: string;
  hecho: boolean;
};

const idCaso = (c: Contacto) => c.id.slice("caso:".length);

/** Une el caso `origen` (sin presupuesto, solicitud ni pedido) dentro de `destino` y lo borra; el rastro queda en «unido». */
async function unirCasos(origenId: string, destinoId: string, senales: Senal[]): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await bloquearClaves(tx, [`c:${origenId}`, `c:${destinoId}`]);
    const [o, d] = await Promise.all([
      tx.caso.findUnique({ where: { id: origenId }, include: { inbound: { select: { id: true, fromPhone: true, quoteId: true } }, _count: { select: { quotes: true, orders: true, priceRequests: true, analyses: true } } } }),
      tx.caso.findUnique({ where: { id: destinoId }, include: { quotes: { where: { deletedAt: null, OR: [{ sentAt: { not: null } }, { paidAt: { not: null } }] }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true } }, customer: { select: { id: true, phone: true } } } }),
    ]);
    if (!o || !d || o._count.quotes + o._count.orders + o._count.priceRequests > 0) return false;
    // Quien resolvió este caso hace un momento aún puede escribir con su id (lectura, presupuesto): el siguiente barrido.
    if (!reposado(o.lastActivityAt, new Date())) return false;
    const quoteId = d.quotes[0]?.id ?? null;
    const sinPresupuesto = o.inbound.filter((m) => !m.quoteId).map((m) => m.id);
    await tx.inboundEmail.updateMany({ where: { casoId: origenId }, data: { casoId: destinoId } });
    if (quoteId && sinPresupuesto.length) await tx.inboundEmail.updateMany({ where: { id: { in: sinPresupuesto } }, data: { quoteId } });
    await tx.documentAnalysis.updateMany({ where: { casoId: origenId }, data: { casoId: destinoId } });
    await tx.entrada.updateMany({ where: { casoId: origenId }, data: { casoId: destinoId } });
    await tx.lecturaLote.updateMany({ where: { casoId: origenId }, data: { casoId: destinoId } });
    await tx.caso.update({
      where: { id: destinoId },
      data: {
        pares: [...new Set([...d.pares, ...o.pares])],
        ...(!d.email && o.email ? { email: o.email } : {}),
        ...(!d.phone9 && o.phone9 ? { phone9: o.phone9 } : {}),
        ...(!d.nombre && o.nombre ? { nombre: o.nombre } : {}),
      },
    });
    const telefono = o.inbound.find((m) => m.fromPhone)?.fromPhone;
    if (d.customer && !d.customer.phone && telefono) await tx.customer.update({ where: { id: d.customer.id }, data: { phone: telefono } });
    await tx.casoEvento.create({
      data: {
        casoId: destinoId,
        tipo: "unido",
        dedupeKey: `unido:${origenId}`,
        actor: ACTOR,
        payload: {
          regla: senales.join("+"),
          absorbido: { id: o.id, ref: o.ref, origen: o.origen, identityKey: o.identityKey, email: o.email, phone9: o.phone9, nombre: o.nombre, pares: o.pares, createdAt: o.createdAt.toISOString() },
          movidos: { inbound: o.inbound.map((m) => m.id), documentos: o._count.analyses },
          telefonoApuntado: !d.phone9 && !!o.phone9,
        },
      },
    });
    await tx.caso.delete({ where: { id: origenId } });
    return true;
  }, { timeout: 15_000 });
}

/** Entrantes sin caso del mismo remitente → al caso con el que casan (y a su presupuesto enviado, si lo hay). */
async function adjuntarSueltos(ms: Suelto[], canal: Canal, destinoId: string, senales: Senal[]): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const d = await tx.caso.findUnique({ where: { id: destinoId }, select: { email: true, phone9: true, nombre: true, quotes: { where: { deletedAt: null, OR: [{ sentAt: { not: null } }, { paidAt: { not: null } }] }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } } });
    if (!d) return false;
    const ids = ms.map((m) => m.id);
    const hechos = await tx.inboundEmail.updateMany({ where: { id: { in: ids }, casoId: null }, data: { casoId: destinoId } });
    if (!hechos.count) return false;
    if (d.quotes[0]) await tx.inboundEmail.updateMany({ where: { id: { in: ids }, quoteId: null }, data: { quoteId: d.quotes[0].id } });
    const phone9 = telefono9(ms[0].fromPhone, ms[0].fromEmail);
    const email = emailReal(ms[0].fromEmail, propios());
    await tx.caso.update({ where: { id: destinoId }, data: { ...(!d.phone9 && phone9 ? { phone9 } : {}), ...(!d.email && email ? { email } : {}), ...(!d.nombre && ms[0].fromName ? { nombre: ms[0].fromName } : {}) } });
    await tx.casoEvento.create({ data: { casoId: destinoId, tipo: "adjuntado", actor: ACTOR, payload: { entrada: canal, regla: `casado:${senales.join("+")}`, inbound: ids } } });
    return true;
  }, { timeout: 15_000 });
}

/**
 * Barrido de las últimas `horas`: casa lo que coincide fuerte y devuelve también lo dudoso.
 * `dryRun` no escribe nada (scripts/casar-barrido.ts).
 */
export async function casarRecientes(opts: { ahora?: Date; horas?: number; dryRun?: boolean } = {}): Promise<ResultadoCasado[]> {
  const ahora = opts.ahora || new Date();
  const { contactos, mensajes } = await cargar(new Date(ahora.getTime() - (opts.horas ?? VENTANA_CASADO_HORAS) * 36e5));
  const vivos = new Map(contactos.map((c) => [c.id, c]));
  const out: ResultadoCasado[] = [];
  const turnos: { m: Contacto; ms?: Suelto[] }[] = [
    ...mensajes.map((x) => ({ m: x.contacto, ms: x.ms })),
    ...contactos.filter(absorbible).sort((a, b) => Number(b.canal === "whatsapp" || b.canal === "email") - Number(a.canal === "whatsapp" || a.canal === "email")).map((m) => ({ m })),
  ];
  for (const { m, ms } of turnos) {
    if (!ms && !vivos.has(m.id)) continue;
    const r = decidirCasado(vivos.get(m.id) || m, [...vivos.values()]);
    if (r.accion === "nada") continue;
    if (r.accion === "dudoso") {
      out.push({ accion: "dudoso", de: m.etiqueta, con: r.posibles.map((p) => p.etiqueta), motivo: r.motivo, hecho: false });
      continue;
    }
    let hecho = false;
    if (!opts.dryRun) {
      try {
        hecho = ms ? await adjuntarSueltos(ms, m.canal, idCaso(r.con), r.senales) : await unirCasos(idCaso(m), idCaso(r.con), r.senales);
      } catch (err) {
        console.error("[casar] no se pudo casar", m.id, r.con.id, err);
      }
    }
    out.push({ accion: "casar", de: m.etiqueta, con: [r.con.etiqueta], senales: r.senales, hecho });
    // El destino hereda los identificadores del absorbido para el resto del barrido.
    const d = r.con;
    vivos.set(d.id, { ...d, emails: uniq([...d.emails, ...m.emails]), phones: uniq([...d.phones, ...m.phones]), hashes: uniq([...d.hashes, ...m.hashes]), pares: uniq([...d.pares, ...m.pares]) });
    vivos.delete(m.id);
  }
  return out;
}

/** Fail-open: nunca tumba a quien lo llama. */
export async function casarEnSombra(motivo: string): Promise<void> {
  try {
    const hechos = (await casarRecientes()).filter((r) => r.hecho);
    if (hechos.length) console.log(`[casar] ${motivo}:`, hechos.map((r) => `${r.de} → ${r.con[0]} (${r.senales?.join("+")})`).join("; "));
  } catch (err) {
    console.error(`[casar] barrido falló (${motivo}):`, err);
  }
}

const CANAL_VIA: Record<string, Canal> = { puerta: "web", whatsapp: "whatsapp", email: "email" };

/** Leads que siguen en el aviso y se parecen a un caso con presupuesto: «¿es el mismo que 2026-00462?» con enlace. */
export async function sugerirCasados(leads: SlaLead[], ahora: Date): Promise<void> {
  if (leads.length === 0) return;
  try {
    const { contactos } = await cargar(new Date(ahora.getTime() - VENTANA_CASADO_HORAS * 36e5));
    const conNegocio = contactos.filter((c) => c.negocio);
    for (const l of leads) {
      const m: Contacto = {
        id: `lead:${l.root}`,
        tipo: "lead",
        canal: CANAL_VIA[l.via.find((v) => v === "whatsapp" || v === "email") || l.via[0]] || "otro",
        nombre: l.name,
        emails: uniq([emailReal(l.email, propios())]),
        phones: uniq([telefono9(l.phone)]),
        hashes: [],
        pares: uniq(l.pairs.map((p) => normPar(p.replace("→", ">")))),
        desde: l.firstAt,
        hasta: l.firstAt,
        negocio: false,
        agencia: false,
        abierto: true,
        etiqueta: l.name || l.email || l.phone || "lead",
        href: "",
      };
      const r = decidirCasado(m, conNegocio);
      const posibles = r.accion === "dudoso" ? r.posibles : r.accion === "casar" ? [r.con] : [];
      if (posibles.length) l.quizas = { texto: preguntaCasado(posibles), enlaces: posibles.map((p) => ({ etiqueta: p.etiqueta, href: abs(p.href) })) };
    }
  } catch (err) {
    console.error("[casar] sugerencias fallaron:", err);
  }
}
