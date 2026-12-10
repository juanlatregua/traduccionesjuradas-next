import { prisma } from "@/lib/prisma";
import { buildSupplierPaidEvent, type SupplierPaidInput } from "@/lib/supplier-paid-payload";

export async function markOrderSupplierPaidFromLavori(
  opts: SupplierPaidInput & { orderId: string; dryRun?: boolean }
): Promise<{ changed: boolean; before: string; after: string }> {
  const { orderId, dryRun, ...input } = opts;
  const latest = await prisma.orderEvent.findFirst({
    where: { orderId, type: "finance.supplier_invoice.updated" },
    orderBy: { createdAt: "desc" },
    select: { payload: true },
  });
  const prev = (latest?.payload as Record<string, unknown> | null) || null;
  const before = String(prev?.status || "PENDING_REQUEST").toUpperCase();
  const decision = buildSupplierPaidEvent(prev, input);
  if (!decision.changed) return { changed: false, before, after: before };
  if (!dryRun) {
    await prisma.orderEvent.create({
      data: {
        orderId,
        type: "finance.supplier_invoice.updated",
        message: decision.message,
        payload: decision.payload as any,
      },
    });
  }
  return { changed: true, before, after: "PAID" };
}

/* pago_marcado (adenda 14-sep-2026, orden de Juan: «las facturas están en lavori,
   crea un vínculo entre los dos»): Juan marca PAGADO un encargo de la casa en lavori
   → la factura de ese encargo queda pagada en NUESTRO libro con la fecha de lavori.
   La factura se busca por el encargo (evento factura_subida/recuperada o concepto) y,
   si hay pedido, por pedido+colaborador. No pisa un pago ya sellado. */
export async function marcarFacturaPagadaDesdeLavori(opts: {
  encargoId: string;
  pagadoEn: Date;
  orderReference: string | null;
  dryRun?: boolean;
}) {
  const { encargoId, pagadoEn, orderReference, dryRun } = opts;
  const evs = await prisma.orderEvent.findMany({
    where: { type: { in: ["lavori.factura_subida", "lavori.factura_recuperada"] }, payload: { path: ["encargoId"], equals: encargoId } },
    select: { payload: true },
  });
  const ids = new Set(evs.map((e) => String((e.payload as { expenseId?: unknown } | null)?.expenseId || "")).filter(Boolean));
  const porConcepto = await prisma.expense.findMany({
    where: { category: "colaborador", isAccrual: false, concept: { contains: `encargo ${encargoId}` } },
    select: { id: true },
  });
  porConcepto.forEach((e) => ids.add(e.id));
  let facturas = ids.size
    ? await prisma.expense.findMany({ where: { id: { in: [...ids] }, isAccrual: false }, select: { id: true, paymentStatus: true, supplier: true, payableCents: true } })
    : [];
  if (facturas.length === 0 && orderReference) {
    facturas = await prisma.expense.findMany({
      where: { orderReference, category: "colaborador", isAccrual: false },
      select: { id: true, paymentStatus: true, supplier: true, payableCents: true },
    });
  }
  const pendientes = facturas.filter((f) => f.paymentStatus !== "PAID");
  if (!dryRun) {
    for (const f of pendientes) {
      await prisma.expense.update({ where: { id: f.id }, data: { paymentStatus: "PAID", paidAt: pagadoEn } });
    }
  }
  return { encontradas: facturas.length, marcadas: pendientes, facturas };
}
