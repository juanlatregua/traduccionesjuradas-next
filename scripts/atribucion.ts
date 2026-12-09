/*
  ATRIBUCIÓN — de dónde vienen los clientes que PAGAN.
  Uso:  npx tsx --env-file=.env.local scripts/atribucion.ts [--desde=2026-09-08] [--hasta=2026-12-09] [--dias=90] [--detalle]
  Pedido pagado → Caso → Entrada.procedencia (primera visita si hay cookie) / primer inbound email-WhatsApp.
  Importe = cobrado con IVA. Base = factura (baseCents) o ÷1,21. Margen solo donde hay coste del jurado.
*/
import { prisma } from "@/lib/prisma";
import { canalDePedido } from "@/lib/atribucion";
import { sanearProcedencia } from "@/lib/entrada/procedencia";

type Fila = { n: number; importe: number; base: number; margen: number; conCoste: number };
const eur = (c: number) => (c / 100).toFixed(2).padStart(10);

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
  const hasta = args.hasta ? new Date(`${args.hasta}T23:59:59`) : new Date();
  const desde = args.desde ? new Date(`${args.desde}T00:00:00`) : new Date(hasta.getTime() - Number(args.dias || 90) * 864e5);
  const orders = await prisma.order.findMany({
    where: { paidAt: { gte: desde, lte: hasta }, paymentStatus: "PAID", billingExcluded: false },
    orderBy: { paidAt: "asc" },
    select: {
      reference: true, clientEmail: true, source: true, amountCents: true, supplierCostCents: true, casoId: true, paidAt: true,
      clientInvoice: { select: { baseCents: true } },
      caso: { select: { origen: true, inbound: { orderBy: { receivedAt: "asc" }, select: { channel: true } } } },
    },
  });
  const porCanal = new Map<string, Fila>(), porLanding = new Map<string, Fila>();
  const add = (m: Map<string, Fila>, k: string, o: (typeof orders)[number]) => {
    const f = m.get(k) ?? { n: 0, importe: 0, base: 0, margen: 0, conCoste: 0 };
    const base = o.clientInvoice?.baseCents ?? Math.round(o.amountCents / 1.21);
    f.n++; f.importe += o.amountCents; f.base += base;
    if (o.supplierCostCents != null) { f.conCoste++; f.margen += base - o.supplierCostCents; }
    m.set(k, f);
  };
  for (const o of orders) {
    const recurrente = (await prisma.order.count({ where: { clientEmail: { equals: o.clientEmail, mode: "insensitive" }, paymentStatus: "PAID", billingExcluded: false, paidAt: { lt: o.paidAt! } } })) > 0;
    const entrada = o.casoId ? await prisma.entrada.findFirst({ where: { casoId: o.casoId, NOT: { procedencia: { equals: null as never } } }, orderBy: { createdAt: "asc" }, select: { procedencia: true } }) : null;
    let inbound = (o.caso?.inbound ?? []).map((i) => i.channel);
    if (!inbound.length) {
      const i = await prisma.inboundEmail.findFirst({ where: { fromEmail: { equals: o.clientEmail, mode: "insensitive" }, receivedAt: { lte: o.paidAt! } }, orderBy: { receivedAt: "asc" }, select: { channel: true } });
      if (i) inbound = [i.channel];
    }
    const a = canalDePedido({ recurrente, procedencia: sanearProcedencia(entrada?.procedencia), inbound, casoOrigen: o.caso?.origen ?? null, orderSource: o.source });
    add(porCanal, a.canal, o);
    add(porLanding, a.landing ?? `(sin landing: ${a.canal})`, o);
    if ("detalle" in args) console.log(`${o.paidAt!.toISOString().slice(0, 10)} ${o.reference.padEnd(14)} ${eur(o.amountCents)}  ${a.canal}${a.landing ? ` ${a.landing}` : ""}`);
  }
  const print = (t: string, m: Map<string, Fila>) => {
    console.log(`\n${t}\n${"".padEnd(40)}  pedidos   importe(IVA)      base   margen(con coste)`);
    for (const [k, f] of [...m].sort((x, y) => y[1].importe - x[1].importe))
      console.log(`${k.slice(0, 40).padEnd(40)}  ${String(f.n).padStart(7)} ${eur(f.importe)} ${eur(f.base)} ${f.conCoste ? `${eur(f.margen)} (${f.conCoste}/${f.n})` : "         —"}`);
  };
  console.log(`Pagados ${desde.toISOString().slice(0, 10)} → ${hasta.toISOString().slice(0, 10)}: ${orders.length}`);
  print("POR CANAL", porCanal);
  print("POR LANDING", porLanding);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
