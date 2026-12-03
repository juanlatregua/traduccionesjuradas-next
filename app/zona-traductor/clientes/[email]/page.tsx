import type { Metadata } from "next";
import { authZonaTraductorOrRedirect } from "@/lib/zona-traductor-data";
import { prisma } from "@/lib/prisma";
import { getWorkflowState, getWorkflowStateLabel } from "@/lib/workflow";
import ClientAccessLink from "@/components/ClientAccessLink";
import ClientDeliverForm from "@/components/ClientDeliverForm";
import CustomerEditForm from "@/components/CustomerEditForm";
import MonthlyInvoicePanel from "@/components/MonthlyInvoicePanel";
import { isPeriodClosed, periodLabel } from "@/lib/credit-terms";
import { staffFileHref } from "@/lib/blob-hosts";

export const metadata: Metadata = {
  title: "Cliente — Zona traductor",
  robots: { index: false, follow: false },
};

function eur(c: number) {
  return `${(c / 100).toFixed(2)} €`;
}

type DocRef = { name: string; url: string };

function getSourceDocs(events: any[]): DocRef[] {
  const out: DocRef[] = [];
  for (const e of events) {
    const p = (e.payload as any) || {};
    if (e.type === "presupuesto.submitted" && Array.isArray(p.files)) {
      for (const f of p.files) if (f?.url) out.push({ name: String(f.name || "Documento"), url: String(f.url) });
    }
    if (e.type === "order.source_document_uploaded" && p.fileUrl) {
      out.push({ name: String(p.fileName || "Documento"), url: String(p.fileUrl) });
    }
  }
  const seen = new Set<string>();
  return out.filter((d) => (seen.has(d.url) ? false : (seen.add(d.url), true)));
}

function getDelivered(o: any): DocRef[] {
  const raw = Array.isArray(o.deliveryFilesJson) ? o.deliveryFilesJson : [];
  const list: DocRef[] = raw
    .filter((f: any) => f?.url)
    .map((f: any, i: number) => ({ name: String(f.filename || `Traducción ${i + 1}`), url: String(f.url) }));
  if (!list.length && (o.finalDeliveryFileUrl || o.translatedFileUrl)) {
    list.push({ name: o.finalFilename || "Traducción jurada", url: String(o.finalDeliveryFileUrl || o.translatedFileUrl) });
  }
  return list;
}

export default async function ClienteFolderPage({ params }: { params: { email: string } }) {
  await authZonaTraductorOrRedirect();
  // El email puede venir con mayúsculas distintas a las guardadas → cotejo
  // case-insensitive en todas las fuentes para no partir al cliente.
  let email: string;
  try {
    email = decodeURIComponent(params.email);
  } catch {
    email = params.email;
  }
  const ci = (v: string) => ({ equals: v, mode: "insensitive" as const });

  const [customer, orders, quotes, invoices, monthlyInvoices] = await Promise.all([
    prisma.customer.findFirst({
      where: { email: ci(email) },
      include: {
        intermediary: { select: { name: true, email: true } },
        referrals: { select: { name: true, email: true, isBusiness: true }, orderBy: { name: "asc" } },
      },
    }),
    prisma.order.findMany({
      where: { clientEmail: ci(email) },
      orderBy: { createdAt: "desc" },
      include: {
        events: { select: { type: true, payload: true, createdAt: true }, orderBy: { createdAt: "desc" } },
        clientInvoice: { select: { number: true, totalCents: true, status: true } },
        quote: { select: { id: true, quoteNumber: true } },
      },
    }),
    prisma.quote.findMany({
      where: { customerEmail: ci(email) },
      orderBy: { createdAt: "desc" },
      select: { id: true, quoteNumber: true, status: true, total: true, customerName: true, createdAt: true },
    }),
    // Solo facturas SUELTAS (sin pedido): las ligadas a un pedido ya salen en su fila.
    prisma.clientInvoice.findMany({
      where: { email: ci(email), orderId: null, periodKey: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, number: true, status: true, totalCents: true, paidAt: true, holderNames: true, paymentProofUrl: true, createdAt: true },
    }),
    // Facturas AGRUPADAS del mes (crédito mensual): borradores vivos + emitidas.
    prisma.clientInvoice.findMany({
      where: { email: ci(email), periodKey: { not: null } },
      orderBy: [{ periodKey: "desc" }, { createdAt: "desc" }],
      select: {
        id: true, number: true, status: true, periodKey: true, totalCents: true, dueDate: true, paidAt: true, issuedAt: true, annulledAt: true,
        monthlyOrders: { select: { reference: true, title: true, amountCents: true, deliveryState: true }, orderBy: { createdAt: "asc" } },
      },
    }),
  ]);
  const now = new Date();
  const monthly = monthlyInvoices.map((m) => ({
    id: m.id,
    number: m.number,
    status: m.status,
    periodKey: String(m.periodKey),
    label: periodLabel(m.periodKey),
    closed: isPeriodClosed(m.periodKey, now),
    totalCents: m.totalCents,
    dueDate: m.dueDate ? m.dueDate.toISOString() : null,
    paidAt: m.paidAt ? m.paidAt.toISOString() : null,
    issuedAt: m.issuedAt ? m.issuedAt.toISOString() : null,
    annulled: Boolean(m.annulledAt),
    orders: m.monthlyOrders.map((o) => ({ reference: o.reference, title: o.title, amountCents: o.amountCents, deliveryState: o.deliveryState })),
  }));

  // Mismo orden de preferencia que la lista de clientes, para que el nombre no diverja.
  const name =
    customer?.companyName ||
    customer?.name ||
    customer?.fiscalName ||
    orders.find((o) => o.clientName)?.clientName ||
    quotes.find((q) => q.customerName)?.customerName ||
    email;
  // Cobrado = pedidos pagados + facturas sueltas cobradas (sin orderId, para no
  // duplicar la factura espejo del pedido). Mismo cálculo que la lista de clientes.
  const issuedInvoiceCount = invoices.filter((i) => i.status === "ISSUED").length;
  const totalPaid =
    orders.filter((o) => o.paymentStatus === "PAID").reduce((s, o) => s + o.amountCents, 0) +
    invoices.filter((i) => i.status === "ISSUED" && i.paidAt).reduce((s, i) => s + i.totalCents, 0);
  const card = "rounded-2xl border border-[#D5DAE1] bg-white p-5";

  return (
    <div className="min-h-screen bg-[#F6F7F9]">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
        <div>
          <a href="/zona-traductor/clientes" className="text-xs font-semibold text-[#1A2E4A] hover:underline">
            ← Clientes
          </a>
          <h1 className="mt-1 text-2xl font-semibold text-[#1A2E4A]">{name}</h1>
          <p className="text-sm text-[#52606D]">
            {email} · {orders.length} pedido(s) · {quotes.length} presupuesto(s) · {issuedInvoiceCount} factura(s) suelta(s) · {eur(totalPaid)} cobrado
          </p>
          {customer && (
            <div className="mt-3">
              <CustomerEditForm
                customer={{
                  id: customer.id,
                  name: customer.name,
                  email: customer.email,
                  phone: customer.phone,
                  companyName: customer.companyName,
                  fiscalName: customer.fiscalName,
                  nif: customer.nif,
                  address: customer.address,
                  city: customer.city,
                  postalCode: customer.postalCode,
                  country: customer.country,
                  notes: customer.notes,
                  isBusiness: customer.isBusiness,
                  autoConfirmPayment: customer.autoConfirmPayment,
                  creditEnabled: customer.creditEnabled,
                  creditDays: customer.creditDays,
                  billingCycle: customer.billingCycle === "MONTHLY" ? "MONTHLY" : "PER_ORDER",
                  intermediaryEmail: customer.intermediary?.email ?? null,
                }}
              />
            </div>
          )}
        </div>

        <ClientAccessLink email={email} />

        <ClientDeliverForm email={email} />

        {customer?.intermediary && (
          <div className={card}>
            <p className="text-sm text-[#52606D]">
              Traído por <span className="font-medium text-[#1F2933]">{customer.intermediary.name}</span>{" "}
              <a href={`/zona-traductor/clientes/${encodeURIComponent(customer.intermediary.email)}`} className="text-[#1A2E4A] hover:underline">
                ({customer.intermediary.email})
              </a>
            </p>
          </div>
        )}

        {customer && customer.referrals.length > 0 && (
          <div className={card}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">
              Sus clientes ({customer.referrals.length}) · intermediario
            </h2>
            <div className="mt-3 divide-y divide-[#D5DAE1] rounded-xl border border-[#D5DAE1]">
              {customer.referrals.map((r) => (
                <a
                  key={r.email}
                  href={`/zona-traductor/clientes/${encodeURIComponent(r.email)}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-[#F6F7F9]"
                >
                  <span className="font-medium text-[#1A2E4A]">
                    {r.name || r.email}
                    {r.isBusiness && <span className="ml-2 rounded bg-[#F6F7F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#1A2E4A]">B2B</span>}
                  </span>
                  <span className="text-[#52606D]">{r.email}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {customer && (customer.nif || customer.fiscalName || customer.address || customer.companyName || customer.creditEnabled) && (
          <div className={card}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">Datos fiscales</h2>
            <div className="mt-2 grid gap-1 text-sm text-[#1F2933] sm:grid-cols-2">
              {customer.fiscalName && <p>Nombre fiscal: <span className="text-[#1F2933]">{customer.fiscalName}</span></p>}
              {customer.nif && <p>NIF: <span className="text-[#1F2933]">{customer.nif}</span></p>}
              {customer.companyName && <p>Empresa: <span className="text-[#1F2933]">{customer.companyName}</span></p>}
              {(customer.address || customer.city) && (
                <p>Dirección: <span className="text-[#1F2933]">{[customer.address, customer.postalCode, customer.city].filter(Boolean).join(", ")}</span></p>
              )}
              {customer.isBusiness && (
                <p className="text-[#1A2E4A]">Cliente B2B{customer.autoConfirmPayment ? " · pago auto-confirmado" : ""}</p>
              )}
              {customer.creditEnabled && (
                <p className="text-[#1A2E4A]">
                  Cliente de crédito · vence a {customer.creditDays} días
                  {!customer.nif || !customer.fiscalName ? <span className="text-[#7A5A10]"> · falta razón social o NIF</span> : ""}
                </p>
              )}
            </div>
          </div>
        )}

        <div className={card}>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">
            Pedidos · documentos · traducciones · facturas · presupuestos
          </h2>
          {orders.length === 0 ? (
            <p className="mt-2 text-sm text-[#52606D]">Sin pedidos.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {orders.map((o) => {
                const docs = getSourceDocs(o.events);
                const delivered = getDelivered(o);
                const state = getWorkflowState(o as any);
                return (
                  <div key={o.reference} className="rounded-xl border border-[#D5DAE1] bg-[#F6F7F9] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <a href={`/zona-traductor/pedido/${o.reference}`} className="font-mono text-sm font-semibold text-[#1A2E4A] hover:underline">
                          {o.reference}
                        </a>
                        <span className="ml-2 text-xs text-[#52606D]">
                          {o.langPair || ""} · {eur(o.amountCents)} · {getWorkflowStateLabel(state)}
                        </span>
                      </div>
                      <a href={`/zona-traductor/pedido/${o.reference}`} className="rounded-lg border border-[#D5DAE1] px-2.5 py-1 text-xs text-[#1F2933] hover:bg-[#F6F7F9]">
                        Abrir pedido →
                      </a>
                    </div>
                    <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
                      <div>
                        <p className="font-semibold text-[#52606D]">Originales</p>
                        {docs.length ? (
                          docs.map((d, i) => (
                            <a key={i} href={staffFileHref(d.url)} target="_blank" rel="noopener noreferrer" className="block truncate text-[#1A2E4A] hover:underline" title={d.name}>
                              📄 {d.name}
                            </a>
                          ))
                        ) : (
                          <p className="text-[#52606D]">—</p>
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-[#52606D]">Traducciones</p>
                        {delivered.length ? (
                          delivered.map((d, i) => (
                            <a key={i} href={staffFileHref(d.url)} target="_blank" rel="noopener noreferrer" className="block truncate text-[#1F6B45] hover:underline" title={d.name}>
                              ✓ {d.name}
                            </a>
                          ))
                        ) : (
                          <p className="text-[#52606D]">—</p>
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-[#52606D]">Factura / presupuesto</p>
                        {o.clientInvoice?.status === "ISSUED" ? (
                          <a href={`/api/orders/${o.reference}/invoice-pdf`} className="block text-[#1F6B45] hover:underline">
                            🧾 {o.clientInvoice.number} (PDF)
                          </a>
                        ) : (
                          <p className="text-[#52606D]">sin factura</p>
                        )}
                        {o.quote && (
                          <a href={`/zona-traductor/presupuestos/${o.quote.id}`} className="block text-[#1F2933] hover:underline">
                            Presupuesto {o.quote.quoteNumber}
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Presupuestos del cliente (incluye los que aún no son pedido) */}
        <div className={card}>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">Presupuestos</h2>
          {quotes.length === 0 ? (
            <p className="mt-2 text-sm text-[#52606D]">Sin presupuestos.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#D5DAE1] rounded-xl border border-[#D5DAE1]">
              {quotes.map((q) => (
                <a
                  key={q.id}
                  href={`/zona-traductor/presupuestos/${q.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-[#F6F7F9]"
                >
                  <span className="font-mono font-semibold text-[#1A2E4A]">{q.quoteNumber}</span>
                  <span className="text-xs text-[#52606D]">{q.status}</span>
                  <span className="tabular-nums text-[#1F2933]">{eur(Math.round(Number(q.total) * 100))}</span>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Facturas libres del cliente (las ligadas a pedidos salen en su fila arriba) */}
        <MonthlyInvoicePanel invoices={monthly} billingCycle={customer?.billingCycle || "PER_ORDER"} />

        <div className={card}>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">Facturas sueltas (sin pedido)</h2>
          {invoices.length === 0 ? (
            <p className="mt-2 text-sm text-[#52606D]">Sin facturas.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#D5DAE1] rounded-xl border border-[#D5DAE1]">
              {invoices.map((inv) => {
                const issued = inv.status === "ISSUED";
                return (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#1A2E4A]">{inv.number || "borrador"}</span>
                      {issued ? (
                        inv.paidAt ? (
                          <span className="rounded-full bg-[#EEF7F1] px-2 py-0.5 text-[10px] font-semibold text-[#1F6B45]">Cobrada</span>
                        ) : (
                          <span className="rounded-full bg-[#FDF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#A12B2B]">Pendiente</span>
                        )
                      ) : (
                        <span className="rounded-full bg-[#FFF8E6] px-2 py-0.5 text-[10px] font-semibold text-[#7A5A10]">Borrador</span>
                      )}
                    </div>
                    {inv.holderNames && <span className="text-xs text-[#52606D]">{inv.holderNames}</span>}
                    <div className="flex items-center gap-3">
                      <span className="tabular-nums text-[#1F2933]">{eur(inv.totalCents)}</span>
                      <a href={`/api/invoices/${inv.id}/pdf`} target="_blank" rel="noreferrer" className="text-xs text-[#1A2E4A] hover:underline">
                        PDF
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
