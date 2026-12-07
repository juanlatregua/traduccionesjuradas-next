import { prisma } from "@/lib/prisma";
import type { CustomerRate } from "@/lib/dinero/customer-rate.ts";

/** Precios pactados del cliente: el del caso; si no, el Customer de ese email (o que lo tiene en copia de sus presupuestos). */
export async function customerRatesFor(o: { casoId?: string | null; email?: string | null }): Promise<CustomerRate[]> {
  const email = String(o.email || "").trim().toLowerCase();
  const caso = o.casoId ? await prisma.caso.findUnique({ where: { id: o.casoId }, select: { customerId: true } }) : null;
  const ids = new Set<string>();
  if (caso?.customerId) ids.add(caso.customerId);
  else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const cs = await prisma.customer.findMany({ where: { OR: [{ email }, { quoteCcEmails: { has: email } }] }, select: { id: true }, take: 5 });
    // Dos fichas distintas para el mismo email: no se adivina cuál es, tarifa estándar.
    if (cs.length === 1) ids.add(cs[0].id);
  }
  if (ids.size === 0) return [];
  const rows = await prisma.customerRate.findMany({ where: { customerId: { in: [...ids] } }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => ({ sourceLang: r.sourceLang, targetLang: r.targetLang, rule: r.rule, apostille: r.apostille, pages: r.pages, cents: r.cents, note: r.note }));
}
