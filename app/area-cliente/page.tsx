import type { Metadata } from "next";
import { clientVisibleDeliveryFiles } from "@/lib/client-delivery";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import GuestOrderLookup from "@/components/GuestOrderLookup";
import ClientAccessForm from "@/components/ClientAccessForm";
import { prisma } from "@/lib/prisma";
import { getClientPortalData, getClientSolicitudes } from "@/lib/client-portal";
import { langLabel } from "@/lib/client-solicitudes";
import { verifyClientToken } from "@/lib/client-token";
import { buildSignedOrderUrl } from "@/lib/order-token";
import { decimalToNumber } from "@/lib/quotes";
import {
  getAc,
  acIntl,
  getDeliveryStateLabel,
  getPaymentStateLabel,
  getQuoteStatusLabel,
} from "@/lib/i18n/area-cliente";
import { isStaffEmail } from "@/lib/staff-access";
import AutoRefresh from "@/components/AutoRefresh";
import { clientFileLink } from "@/lib/file-links";

export const metadata: Metadata = {
  title: "Área de cliente",
  description: "Tu zona: presupuestos, pedidos, facturas y descargas.",
  robots: { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: "es_ES",
    siteName: "TraduccionesJuradas.net",
    title: "Su zona de cliente · TraduccionesJuradas.net",
    description: "Sus traducciones juradas y facturas, listas para descargar cuando las necesite. Sin contraseña.",
    images: [{ url: "https://www.traduccionesjuradas.net/opengraph-image.png", width: 1200, height: 630, alt: "Su zona de cliente · TraduccionesJuradas.net" }],
  },
};

function eur(cents: number) {
  return `${(cents / 100).toFixed(2)} EUR`;
}

export default async function AreaClientePage({
  searchParams,
}: {
  searchParams?: { email?: string; token?: string };
}) {
  const session = await getServerSession(authOptions);
  const tokenEmail = (searchParams?.email || "").trim().toLowerCase();
  const token = (searchParams?.token || "").trim();

  // Acceso por SESIÓN (Google) o por TOKEN firmado enviado al email del cliente.
  let clientEmail: string | null = null;
  if (session?.user?.email) clientEmail = session.user.email.trim().toLowerCase();
  else if (tokenEmail && token && verifyClientToken(tokenEmail, token)) clientEmail = tokenEmail;

  if (!clientEmail) {
    // Gate previo a la autenticación: aún no conocemos el idioma del cliente → español.
    const tg = getAc(null).index;
    const tgc = getAc(null).common;
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <section className="rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-encre sm:text-3xl">{tg.gateTitle}</h1>
          <p className="mt-2 text-sm text-sepia">
            {tg.gateIntro}
          </p>
          <div className="mt-5">
            <ClientAccessForm />
          </div>

          <div className="mt-8 border-t border-cream pt-6">
            <p className="text-sm text-sepia">{tg.gateLookupPrompt}</p>
            <div className="mt-3">
              <GuestOrderLookup />
            </div>
          </div>

          <div className="mt-8 border-t border-cream pt-6">
            <p className="text-sm text-sepia">{tg.gateGooglePrompt}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              <GoogleSignInButton
                callbackUrl="/area-cliente"
                label={tg.googleSignIn}
                className="rounded-2xl bg-encre px-4 py-2 font-semibold text-white hover:bg-encre"
              />
              <Link href="/" className="rounded-2xl border border-cream px-4 py-2 font-semibold text-sepia hover:bg-cream">
                {tgc.backHome}
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const data = await getClientPortalData(clientEmail);
  const orders = data?.orders || [];
  const quotes = data?.quotes || [];
  const invoices = data?.invoices || [];
  const customer = data?.customer || null;
  const isStaff = isStaffEmail(clientEmail);
  const solicitudes = await getClientSolicitudes(clientEmail, [...orders, ...quotes]);

  // El idioma del cliente vive en Order.clientLocale (no en Customer): usamos el del
  // pedido más reciente (orders viene ordenado por createdAt desc).
  const lang = orders[0]?.clientLocale ?? solicitudes[0]?.lang;
  const t = getAc(lang).index;
  const tc = getAc(lang).common;
  const intl = acIntl(lang);

  // Si este cliente es INTERMEDIARIO (tiene clientes que cuelgan de él), los lista.
  const referrals = customer
    ? await prisma.customer.findMany({
        where: { intermediaryId: customer.id },
        select: { name: true, email: true, isBusiness: true },
        orderBy: { name: "asc" },
      })
    : [];
  // Propaga el acceso (magic-link) del intermediario a la vista de cada cliente suyo.
  const subClientHref = (subEmail: string) => {
    const base = `/area-cliente/cliente/${encodeURIComponent(subEmail)}`;
    if (tokenEmail && token) {
      return `${base}?email=${encodeURIComponent(tokenEmail)}&token=${encodeURIComponent(token)}`;
    }
    return base;
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-12">
      <AutoRefresh intervalMs={30000} idleMs={45000} />

      {/* Cabecera + ficha del cliente */}
      <section className="rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-bleu">{t.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-encre sm:text-3xl">
          {customer?.companyName || customer?.name || session?.user?.name || clientEmail}
        </h1>
        <p className="mt-1 text-sm text-sepia">{clientEmail}</p>

        {customer && (customer.nif || customer.address) && (
          <div className="mt-4 rounded-2xl border border-cream bg-parchment p-4 text-sm text-sepia">
            <p className="text-xs font-semibold uppercase tracking-wide text-graphite">{t.fiscalData}</p>
            {customer.fiscalName && <p className="mt-1 font-semibold text-encre">{customer.fiscalName}</p>}
            {customer.nif && <p>{t.nif}: {customer.nif}</p>}
            {(customer.address || customer.city) && (
              <p>{[customer.address, customer.postalCode, customer.city, customer.country].filter(Boolean).join(" · ")}</p>
            )}
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          <Stat label={t.statQuotes} value={quotes.length} />
          <Stat label={t.statOrders} value={orders.length} />
          <Stat label={t.statDelivered} value={orders.filter((o) => o.deliveryState === "TRADUCIDO").length} />
          <Stat label={t.statInvoices} value={invoices.length} />
        </div>

        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <Link
            href={`/expediente?email=${encodeURIComponent(clientEmail)}${
              customer?.companyName || customer?.name
                ? `&name=${encodeURIComponent(customer.companyName || customer.name || "")}`
                : ""
            }`}
            className="rounded-2xl bg-bleu px-4 py-2 font-semibold text-white hover:bg-bleu-dark"
          >
            {t.uploadNewOrder}
          </Link>
          {session && (
            <a href="/api/auth/signout?callbackUrl=/" className="rounded-2xl border border-cream px-4 py-2 font-semibold text-sepia hover:bg-cream">
              {t.signOut}
            </a>
          )}
          {isStaff && (
            <Link href="/zona-traductor" className="rounded-2xl border border-bleu px-4 py-2 font-semibold text-bleu hover:bg-cream">
              {t.translatorZone}
            </Link>
          )}
        </div>
      </section>

      {/* Mis clientes (si este cliente es intermediario) */}
      {referrals.length > 0 && (
        <section className="mt-6 rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-semibold text-encre">{t.myClients}</h2>
          <p className="mt-1 text-sm text-sepia">{t.myClientsIntro}</p>
          <div className="mt-4 divide-y divide-cream rounded-2xl border border-cream">
            {referrals.map((r) => (
              <a
                key={r.email}
                href={subClientHref(r.email)}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-parchment"
              >
                <span className="font-semibold text-encre">{r.name || r.email}</span>
                <span className="text-sepia">{r.email} →</span>
              </a>
            ))}
          </div>
        </section>
      )}

      {solicitudes.length > 0 && (
        <section className="mt-6 rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-semibold text-encre">{t.mySolicitudes}</h2>
          <ul className="mt-3 space-y-2 text-sm text-sepia">
            {solicitudes.map((s) => {
              const pair = [langLabel(s.source, intl), s.targets.map((c) => langLabel(c, intl)).filter(Boolean).join(", ")].filter(Boolean).join(" → ");
              const plazo = s.urgency === "ASAP" ? t.solicitudAsap : s.urgency === "FLEXIBLE" ? t.solicitudFlexible : s.neededBy ? t.solicitudFor(s.neededBy.toLocaleDateString(intl, { timeZone: "Europe/Madrid" })) : "";
              const detail = [pair, t.solicitudDocs(s.documentos, s.paginas), plazo].filter(Boolean).join(" · ");
              return (
                <li key={s.id} className="rounded-2xl border border-cream bg-parchment px-4 py-3">
                  <p className="font-semibold text-encre">{t.solicitudSent(s.date.toLocaleDateString(intl, { timeZone: "Europe/Madrid" }))}</p>
                  {detail && <p className="mt-0.5">{detail}</p>}
                  <p className="mt-1 text-xs font-semibold text-bleu">{t.solicitudStatus}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Pedidos (expediente conjunto) */}
      <section className="mt-6 rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
        <h2 className="text-lg font-semibold text-encre">{t.myOrders}</h2>
        {orders.length === 0 ? (
          <p className="mt-3 text-sm text-sepia">{t.noOrders}</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-cream">
            <table className="w-full text-left text-sm">
              <thead className="bg-parchment text-xs uppercase tracking-wide text-graphite">
                <tr>
                  <th className="px-4 py-3">{tc.reference}</th>
                  <th className="px-4 py-3">{tc.date}</th>
                  <th className="px-4 py-3">{t.thDescription}</th>
                  <th className="px-4 py-3">{tc.amount}</th>
                  <th className="px-4 py-3">{t.thPayment}</th>
                  <th className="px-4 py-3">{tc.status}</th>
                  <th className="px-4 py-3">{tc.download}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const files = clientVisibleDeliveryFiles(o);
                  const caseSiblings = (row: { reference: string; caseRef: string | null }) =>
                    row.caseRef ? orders.filter((x) => x.caseRef === row.caseRef && x.reference !== row.reference).map((x) => x.reference) : [];
                  return (
                    <tr key={o.reference} className="border-t border-cream align-top">
                      <td className="px-4 py-3">
                        <a href={buildSignedOrderUrl(o.reference, "estado")} className="font-mono text-xs font-semibold text-bleu hover:underline">
                          {o.reference}
                        </a>
                        {/* Trámite: el cliente amplió y tiene varios pedidos que
                            para él son uno solo (mismo sobre, mismo seguimiento). */}
                        {caseSiblings(o).length > 0 && (
                          <div className="mt-0.5 text-[11px] text-graphite">{t.sameCase(caseSiblings(o).join(", "))}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sepia">{o.createdAt.toLocaleDateString(intl, { timeZone: "Europe/Madrid" })}</td>
                      <td className="px-4 py-3 text-sepia">{o.title}</td>
                      <td className="px-4 py-3 text-sepia">{eur(o.amountCents)}</td>
                      <td className="px-4 py-3 text-sepia">{getPaymentStateLabel(o.paymentStatus, lang)}</td>
                      <td className="px-4 py-3 text-sepia">
                        {getDeliveryStateLabel(o.deliveryState, lang)}
                        {o.trackingNumber ? t.shipmentTracking(o.trackingNumber) : ""}
                      </td>
                      <td className="px-4 py-3">
                        {files.length === 0 ? (
                          <span className="text-xs text-graphite">—</span>
                        ) : (
                          <div className="flex flex-col gap-1">
                            {files.map((f, i) => (
                              <a key={f.url} href={clientFileLink(f.url as string, o.reference, { base: "" })} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-bleu hover:underline">
                                ⬇ {f.filename || (files.length > 1 ? tc.translationN(i + 1) : tc.download1)}
                              </a>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Presupuestos */}
      {quotes.length > 0 && (
        <section className="mt-6 rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-semibold text-encre">{t.myQuotes}</h2>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-cream">
            <table className="w-full text-left text-sm">
              <thead className="bg-parchment text-xs uppercase tracking-wide text-graphite">
                <tr>
                  <th className="px-4 py-3">{tc.invoiceNumberShort}</th>
                  <th className="px-4 py-3">{tc.languages}</th>
                  <th className="px-4 py-3">{tc.total}</th>
                  <th className="px-4 py-3">{tc.status}</th>
                  <th className="px-4 py-3">{t.thQuoteDate}</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {quotes.map((q) => (
                  <tr key={q.id} className="border-t border-cream">
                    <td className="px-4 py-3 font-mono text-xs text-sepia">{q.quoteNumber}</td>
                    <td className="px-4 py-3 text-sepia">{q.sourceLang} → {q.targetLang}</td>
                    <td className="px-4 py-3 text-sepia">{decimalToNumber(q.total).toFixed(2)} EUR</td>
                    <td className="px-4 py-3 text-sepia">{getQuoteStatusLabel(q.status, lang)}</td>
                    <td className="px-4 py-3 text-sepia">{q.createdAt.toLocaleDateString(intl, { timeZone: "Europe/Madrid" })}</td>
                    <td className="px-4 py-3">
                      <a href={`/q/${q.publicToken}`} className="text-xs font-semibold text-bleu hover:underline">
                        {q.paidAt || q.status === "PAID"
                          ? t.quoteSeeReceipt
                          : ["DRAFT", "SENT", "OPENED", "ACCEPTED"].includes(q.status)
                            ? t.quoteSeePay
                            : t.quoteSee}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Facturas */}
      {invoices.length > 0 && (
        <section className="mt-6 rounded-3xl border border-cream bg-card p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-semibold text-encre">{t.myInvoices}</h2>
          <ul className="mt-3 space-y-2 text-sm text-sepia">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cream bg-parchment px-4 py-2">
                <span>
                  <span className="font-semibold text-encre">{inv.number}</span>
                  {inv.issuedAt ? ` · ${inv.issuedAt.toLocaleDateString(intl, { timeZone: "Europe/Madrid" })}` : ""}
                  {inv.concept ? ` · ${inv.concept}` : ""}
                </span>
                <span className="font-semibold text-encre">
                  {eur(inv.totalCents)} {inv.paidAt ? t.invoicePaid : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-graphite">{t.invoicePdfHint}</p>
        </section>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-cream bg-parchment p-3">
      <p className="text-xs uppercase tracking-wide text-graphite">{label}</p>
      <p className="mt-1 text-lg font-bold text-encre">{value}</p>
    </div>
  );
}
