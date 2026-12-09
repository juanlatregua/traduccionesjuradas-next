// lib/no-cliente.ts — «No es cliente» desde la bandeja (orden de Juan, 9-dic-2026).
// Un remitente que no es cliente (medio, agencia, proveedor, alianza) se marca una vez:
// el email se archiva, sus presupuestos en BORRADOR se borran (nunca los enviados), su
// caso se cancela, el vigía deja de avisar de él y el agente de bandeja no le presupuesta.
// La marca es un CasoEvento tipo «no_cliente» (casoId opcional) con email/teléfono.
import { prisma } from "@/lib/prisma";
import { phoneKey, realEmailKey } from "@/lib/client-identity";
import { esNoCliente, type NoClienteSet } from "@/lib/no-cliente-math";

export { esNoCliente, type NoClienteSet };
export const NO_CLIENTE_TIPO = "no_cliente";

export async function cargarNoClientes(): Promise<NoClienteSet> {
  const rows = await prisma.casoEvento.findMany({ where: { tipo: NO_CLIENTE_TIPO }, select: { casoId: true, payload: true } });
  const set: NoClienteSet = { emails: new Set(), phones: new Set(), casos: new Set() };
  for (const r of rows) {
    const p = (r.payload || {}) as { email?: string; phone9?: string };
    if (p.email) set.emails.add(p.email);
    if (p.phone9) set.phones.add(p.phone9);
    if (r.casoId) set.casos.add(r.casoId);
  }
  return set;
}

export type MarcaNoCliente = { borrados: string[]; enviadosIntactos: string[]; casos: number; archivados: number };

export async function marcarNoCliente(inboundId: string, actor: string): Promise<MarcaNoCliente> {
  const row = await prisma.inboundEmail.findUnique({ where: { id: inboundId } });
  if (!row) throw new Error("Email no encontrado.");
  const email = realEmailKey(row.fromEmail);
  const phone9 = phoneKey(row.fromPhone);
  if (!email && !phone9) throw new Error("El mensaje no tiene email ni teléfono con que marcarlo.");

  const ids = [email && `e:${email}`, phone9 && `p:${phone9}`].filter(Boolean) as string[];
  const casos = await prisma.caso.findMany({
    where: { OR: [{ identityKey: { in: ids } }, ...(row.casoId ? [{ id: row.casoId }] : [])] },
    select: { id: true, estado: true },
  });
  const casoIds = casos.map((c) => c.id);

  const quotes = await prisma.quote.findMany({
    where: {
      deletedAt: null,
      OR: [
        ...(row.quoteId ? [{ id: row.quoteId }] : []),
        ...(casoIds.length ? [{ casoId: { in: casoIds } }] : []),
        ...(email ? [{ customerEmail: { equals: email, mode: "insensitive" as const } }] : []),
      ],
    },
    select: { id: true, quoteNumber: true, status: true, sentAt: true, orders: { select: { id: true } } },
  });
  const borrables = quotes.filter((q) => q.status === "DRAFT" && !q.sentAt && q.orders.length === 0);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    if (borrables.length) await tx.quote.updateMany({ where: { id: { in: borrables.map((q) => q.id) } }, data: { deletedAt: now } });
    // Solo casos sin pedido en marcha: un caso con pedido no se cancela desde la bandeja.
    const cancelables = casos.filter((c) => ["ABIERTO", "SIN_JURADO", "PERDIDO"].includes(c.estado)).map((c) => c.id);
    if (cancelables.length) await tx.caso.updateMany({ where: { id: { in: cancelables } }, data: { estado: "CANCELADO", closedAt: now } });
    const payload = { email: email || undefined, phone9: phone9 || undefined, inboundId, quotesBorrados: borrables.map((q) => q.quoteNumber) };
    for (const casoId of casoIds.length ? casoIds : [null]) {
      const ya = await tx.casoEvento.findFirst({ where: { tipo: NO_CLIENTE_TIPO, casoId, dedupeKey: ids[0] } });
      if (!ya) await tx.casoEvento.create({ data: { tipo: NO_CLIENTE_TIPO, casoId, dedupeKey: ids[0], actor, payload } });
    }
  });
  const arch = await prisma.inboundEmail.updateMany({
    where: { status: { in: ["NEW", "DRAFTED"] }, OR: [...(email ? [{ fromEmail: { equals: email, mode: "insensitive" as const } }] : []), ...(phone9 ? [{ fromPhone: { endsWith: phone9 } }] : []), { id: inboundId }] },
    data: { status: "ARCHIVED" },
  });
  return {
    borrados: borrables.map((q) => q.quoteNumber),
    enviadosIntactos: quotes.filter((q) => !borrables.includes(q)).map((q) => q.quoteNumber),
    casos: casoIds.length,
    archivados: arch.count,
  };
}

/** Deshace la marca (no resucita presupuestos borrados ni reabre el caso). */
export async function desmarcarNoCliente(inboundId: string): Promise<number> {
  const row = await prisma.inboundEmail.findUnique({ where: { id: inboundId }, select: { fromEmail: true, fromPhone: true } });
  if (!row) throw new Error("Email no encontrado.");
  const ids = [realEmailKey(row.fromEmail) && `e:${realEmailKey(row.fromEmail)}`, phoneKey(row.fromPhone) && `p:${phoneKey(row.fromPhone)}`].filter(Boolean) as string[];
  const r = await prisma.casoEvento.deleteMany({ where: { tipo: NO_CLIENTE_TIPO, dedupeKey: { in: ids } } });
  return r.count;
}
