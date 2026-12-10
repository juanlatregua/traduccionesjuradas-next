import { readFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { marcarFacturaPagadaDesdeLavori, markOrderSupplierPaidFromLavori } from "@/lib/supplier-paid-from-lavori";

type Pago = {
  encargoId: string;
  motorRef: string | null;
  solicitudRef: string | null;
  nombre: string;
  precioBase: string | null;
  fechaPago: string;
};

const FILE = "/Users/Shared/lavori-pagos-traductores.json";
const apply = process.argv.includes("aplicar");

async function resolveOrder(p: Pago) {
  const sel = { id: true, reference: true } as const;
  if (p.motorRef) {
    const o = await prisma.order.findUnique({ where: { reference: p.motorRef }, select: sel });
    if (o) return o;
  }
  const ev = await prisma.orderEvent.findFirst({
    where: { payload: { path: ["encargoId"], equals: p.encargoId } },
    select: { order: { select: sel } },
  });
  if (ev?.order) return ev.order;
  const ref = p.solicitudRef ? p.solicitudRef.replace(/-precio$/, "") : null;
  const lead = await prisma.lavoriPriceRequest.findFirst({
    where: { OR: [...(ref ? [{ ref }] : []), { encargoId: p.encargoId }] },
    select: { quoteId: true },
  });
  if (lead?.quoteId) {
    return prisma.order.findFirst({ where: { quoteId: lead.quoteId }, select: sel });
  }
  return null;
}

async function main() {
  const data = JSON.parse(readFileSync(FILE, "utf8")) as { pagos: Pago[] };
  const rows: string[][] = [];
  let resolved = 0, flip = 0, already = 0, sinPedido = 0;
  const sin: string[] = [];
  for (const p of data.pagos) {
    const order = await resolveOrder(p);
    if (!order) {
      sinPedido++;
      sin.push(`${p.encargoId} ${p.nombre}`);
      rows.push([p.encargoId, p.nombre, "SIN PEDIDO", "-", "-"]);
      continue;
    }
    resolved++;
    const pagadoEn = new Date(p.fechaPago.replace(" ", "T").replace(/\+00$/, "Z"));
    const price = Number.parseFloat(p.precioBase || "");
    const totalCents = Number.isFinite(price) ? Math.round(price * 100) : null;
    const r = await marcarFacturaPagadaDesdeLavori({ encargoId: p.encargoId, pagadoEn, orderReference: order.reference, dryRun: !apply });
    const s = await markOrderSupplierPaidFromLavori({
      orderId: order.id,
      pagadoEn,
      encargoId: p.encargoId,
      supplierName: r.facturas.find((f) => f.supplier)?.supplier ?? p.nombre,
      totalCents,
      source: "backfill.lavori",
      dryRun: !apply,
    });
    if (s.changed) flip++; else already++;
    rows.push([p.encargoId, p.nombre, order.reference, `${r.encontradas} enc / ${r.marcadas.length} marc`, `${s.before} -> ${s.after}`]);
  }
  console.log(["encargo", "nombre", "pedido", "expense", "proveedor"].join(" | "));
  for (const r of rows) console.log(r.join(" | "));
  console.log(`\n${apply ? "APLICADO" : "DRY-RUN"}: total ${data.pagos.length}, con pedido ${resolved}, pasan a PAID ${flip}, ya PAID ${already}, SIN PEDIDO ${sinPedido}`);
  if (sin.length) console.log("SIN PEDIDO:\n" + sin.join("\n"));
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
