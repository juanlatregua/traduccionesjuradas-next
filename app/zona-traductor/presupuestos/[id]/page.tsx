import type { Metadata } from "next";
import { hrefCaso } from "@/lib/staff-links";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";
import AdminQuoteDetailPanel from "@/components/AdminQuoteDetailPanel";
import RecurrentClientBadge from "@/components/RecurrentClientBadge";
import OpenSiblingsBanner from "@/components/OpenSiblingsBanner";
import { authZonaTraductorOrRedirect } from "@/lib/zona-traductor-data";
import { getQuoteByIdForAdmin } from "@/lib/quote-db";
import { prisma } from "@/lib/prisma";
import { serializeQuote } from "@/lib/quote-serializer";
import { NO_RESPONSE_NOTE } from "@/lib/cierre-math";
import { COMPLETION_EVENT, isPendingCompletion } from "@/lib/q-journey";
import QuoteUnfreezeButton from "@/components/QuoteUnfreezeButton";
import StaffExpedienteIntake from "@/components/StaffExpedienteIntake";
import { presupuestoPaginaUnicaOn } from "@/lib/quote-edit-hydrate";
import { constructorDelPresupuesto } from "@/lib/quote-edit-db";
import { contadorConfig } from "@/lib/contador/core";
import { staffFileHref } from "@/lib/blob-hosts";

export const metadata: Metadata = {
  title: "Zona traductor — Presupuesto",
  robots: { index: false, follow: false },
};

/**
 * S1 de la auditoría de coherencia (27-ago-2026): la ficha del presupuesto vivía
 * SOLO en /admin/quotes/[id], con tema claro y sin la navegación de la zona. Se
 * salía de la lista oscura y se aterrizaba en otra aplicación para volver a
 * entrar. Ahora la ficha vive aquí, en la misma cáscara que la lista, y
 * /admin/quotes/[id] redirige. El panel es EL MISMO componente: no se duplica.
 */
export default async function PresupuestoFichaPage({ params, searchParams = {} }: { params: { id: string }; searchParams?: { nuevaLinea?: string } }) {
  await authZonaTraductorOrRedirect();
  const paginaUnica = presupuestoPaginaUnicaOn();
  const editarHref = paginaUnica ? "#editar" : `/zona-traductor/presupuestos/${params.id}/editar`;

  const quote = await getQuoteByIdForAdmin(params.id);
  if (!quote) notFound();
  const serialized = serializeQuote(quote);
  if (!serialized) notFound();
  const numero = (serialized as any).quoteNumber || "";
  const solicitud = await prisma.lavoriPriceRequest.findFirst({
    where: { quoteId: params.id },
    orderBy: { updatedAt: "desc" },
    select: { ref: true, par: true, status: true, priceCents: true, plazoDias: true, miembroNombre: true },
  });
  // «Pendiente de completar»: el cliente añadió documentos desde /q y no se ha reenviado el presupuesto.
  const [docsEvents, lastSend] = await Promise.all([
    prisma.stripeEventLog.findMany({
      where: { quoteId: params.id, eventType: COMPLETION_EVENT },
      orderBy: { processedAt: "desc" },
      select: { processedAt: true, payload: true },
    }),
    prisma.messageLog.findFirst({
      where: { quoteId: params.id, type: { in: ["PAY_LINK", "RESEND_PAY_LINK"] }, sentAt: { not: null } },
      orderBy: { sentAt: "desc" },
      select: { sentAt: true },
    }),
  ]);
  // Pago congelado por precio del jurado tras el envío (lib/precio-tras-envio).
  const congelacion = await prisma.quote.findUnique({
    where: { id: params.id },
    select: {
      paymentFrozenAt: true,
      paymentFrozenReason: true,
      paidAt: true,
      lines: { select: { supplierUnitCost: true } },
      caso: { select: { id: true, ref: true } },
    },
  });
  // Contador de TraduCAT: la cifra de un escaneado de este presupuesto difiere >5 % de la de Haiku.
  const avisosContador = contadorConfig()
    ? await prisma.contadorTrabajo.findMany({
        where: { avisoQuoteIds: { has: params.id } },
        select: { id: true, avisoJson: true, documentAnalysis: { select: { fileName: true } } },
      })
    : [];
  const costeEstimadoCero =
    !!congelacion?.paymentFrozenAt && congelacion.lines.every((l) => Number(l.supplierUnitCost || 0) <= 0);
  const pendiente = isPendingCompletion(docsEvents.map((e) => e.processedAt), lastSend?.sentAt);
  const constructor = paginaUnica ? await constructorDelPresupuesto(quote, solicitud?.ref ?? null) : null;
  const adjuntos = docsEvents
    .filter((e) => !lastSend?.sentAt || e.processedAt > lastSend.sentAt)
    .flatMap((e) => {
      const p = e.payload as { files?: { url: string; name: string }[]; note?: string } | null;
      return (p?.files || []).map((f) => ({ ...f, note: p?.note }));
    });

  return (
    <div className="min-h-screen bg-[#F6F7F9]">
      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/zona-traductor/presupuestos"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2933] hover:text-[#1A2E4A]"
            >
              <ArrowLeft className="h-4 w-4" />
              Presupuestos
            </Link>
            <span className="text-[#52606D]">·</span>
            <h1 className="font-mono text-sm font-bold text-[#1A2E4A]">{numero}</h1>
            {congelacion?.caso && (
              <Link
                href={hrefCaso(congelacion.caso.id)}
                className="rounded-md border border-[#D5DAE1] bg-[#F6F7F9] px-2 py-0.5 text-xs font-semibold text-[#1A2E4A] hover:bg-[#F6F7F9]"
              >
                Ver caso {congelacion.caso.ref}
              </Link>
            )}
          </div>
          <Link
            href={editarHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5DAE1] px-3 py-1.5 text-sm font-semibold text-[#1F2933] hover:bg-[#F6F7F9]"
          >
            <Pencil className="h-4 w-4" />
            Editar datos y líneas
          </Link>
        </div>
        {/* El panel se pintó para el tema claro; sobre el fondo oscuro se sirve
            en su propia tarjeta blanca para no reescribirlo entero en este paso.
            Repintarlo es S2: aquí lo que se arregla es la NAVEGACIÓN, que era el
            motivo real de perderse. */}
        <div className="mb-4 -mt-2">
          <RecurrentClientBadge email={(serialized as any).customerEmail} phone={(serialized as any).customerPhone} />
          <OpenSiblingsBanner
            email={(serialized as any).customerEmail}
            phone={(serialized as any).customerPhone}
            par={`${(serialized as any).sourceLang}>${(serialized as any).targetLang}`.toUpperCase()}
            excludeQuoteId={params.id}
            excludeLprRef={solicitud?.ref ?? null}
            excludeSession={String((quote as any).expedienteRef || "").startsWith("puerta:") ? String((quote as any).expedienteRef).slice(7) : null}
            casoId={congelacion?.caso?.id ?? null}
          />
        </div>
        {congelacion?.paymentFrozenAt && (
          <div className="mb-4 rounded-lg border border-[#F0C9C9] bg-[#FDF2F2] px-3 py-2 text-sm text-[#A12B2B]">
            <strong>{congelacion.paidAt ? "Cobrado con el pago CONGELADO: no se ha asignado al jurado." : "Pago CONGELADO: el cliente no puede pagar."}</strong>{" "}
            La cifra del jurado llegó tras enviar el presupuesto y deja pérdida.
            {congelacion.paymentFrozenReason && <p className="mt-1 italic">{congelacion.paymentFrozenReason}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <QuoteUnfreezeButton quoteId={params.id} estimatedCostZero={costeEstimadoCero} />
              {solicitud && (
                <Link href={editarHref} className="underline hover:text-[#1A2E4A]">
                  Editar las líneas con la cifra del jurado
                </Link>
              )}
            </div>
          </div>
        )}
        {avisosContador.map((a) => {
          const v = a.avisoJson as { haiku?: number; contador?: number; diffPct?: number } | null;
          return (
            <div key={a.id} className="mb-4 rounded-lg border border-[#E9D8A6] bg-[#FFF8E6] px-3 py-2 text-sm text-[#7A5A10]">
              <strong>Palabras del escaneado {a.documentAnalysis.fileName}:</strong> el contador de TraduCAT ha contado {v?.contador ?? "—"}; este
              presupuesto se hizo con la cifra provisional de Haiku, {v?.haiku ?? "—"} ({v?.diffPct ?? "—"} %). El precio no se ha cambiado:
              {(serialized as any).status === "DRAFT" ? " corrígelo en «Editar datos y líneas» antes de enviarlo." : " decide si se corrige."}
            </div>
          );
        })}
        {pendiente && (
          <div className="mb-4 rounded-lg border border-[#E9D8A6] bg-[#FFF8E6] px-3 py-2 text-sm text-[#7A5A10]">
            <strong>Pendiente de completar:</strong> el cliente dice que faltaban documentos y los ha subido. Envíale el presupuesto actualizado (puede pagar el viejo, pero la página se lo desaconseja).
            <ul className="mt-1 list-disc pl-5">
              {adjuntos.map((f) => (
                <li key={f.url}>
                  <a href={staffFileHref(f.url)} target="_blank" rel="noopener noreferrer" className="underline hover:text-[#1A2E4A]">{f.name}</a>
                </li>
              ))}
            </ul>
            {adjuntos.find((f) => f.note)?.note && <p className="mt-1 italic">«{adjuntos.find((f) => f.note)!.note}»</p>}
          </div>
        )}
        {(serialized as any).status !== "EXPIRED" && (serialized as any).lostReasonNote === NO_RESPONSE_NOTE && (
          <p className="mb-4 rounded-lg border border-[#D5DAE1] bg-[#F6F7F9] px-3 py-2 text-sm text-[#1F2933]">
            Cerrado sin respuesta tras 2º contacto. Sigue pudiendo pagar hasta que caduque; si paga, la marca se borra sola.
          </p>
        )}
        {solicitud && (
          <p className="mb-4 rounded-lg border border-[#BFE0CC] bg-[#EEF7F1] px-3 py-2 text-sm text-[#1F6B45]">
            Solicitud lavori <span className="font-mono">{solicitud.ref}</span> · {solicitud.par} · {solicitud.status}
            {solicitud.priceCents
              ? ` · ${solicitud.miembroNombre || "el traductor"}: ${(solicitud.priceCents / 100).toFixed(2)} €${solicitud.plazoDias ? ` · ${solicitud.plazoDias} días` : ""}`
              : " · sin precio del traductor todavía"}
            . El pago de este presupuesto avisa a ese encargo; para cambiar algo, «Editar datos y líneas».
          </p>
        )}
        <div className="rounded-[14px] border border-[#D5DAE1] bg-white p-1">
          <AdminQuoteDetailPanel initialQuote={serialized as any} />
        </div>
        {constructor && (
          <section id="editar" className="mt-6 scroll-mt-4">
            <h2 className="mb-3 text-lg font-bold text-[#1A2E4A]">Constructor · {numero}</h2>
            <StaffExpedienteIntake
              mode="edit"
              quote={constructor.quote}
              analysisDocs={constructor.analysisDocs}
              expedienteRef={constructor.expedienteRef}
              puertaSession={constructor.puertaSession}
              casoId={constructor.casoId}
              solicitudesVivas={constructor.solicitudesVivas}
              nuevaLinea={searchParams.nuevaLinea === "1"}
            />
          </section>
        )}
      </main>
    </div>
  );
}
