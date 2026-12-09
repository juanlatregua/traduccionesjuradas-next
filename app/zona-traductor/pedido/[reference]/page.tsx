import { includesFrench } from "@/lib/price-request-ack";
import { deadlineLine, isUrgentDeadline } from "@/lib/needed-by";
import { hrefCaso } from "@/lib/staff-links";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getStaffRole, isStaffEmail } from "@/lib/staff-access";
import { readVerifiedOtpToken, STAFF_OTP_VERIFIED_COOKIE } from "@/lib/staff-otp";
import { prisma } from "@/lib/prisma";
import { getWorkflowState, getWorkflowStateLabel, getNextWorkflowStates } from "@/lib/workflow";
import { getFinanceSnapshot } from "@/lib/finance";
import { getSourceDocumentsFromEvents } from "@/lib/order-source-documents";
import {
  getOrderActionStage,
  getNextBestAction,
  getOrderGates,
} from "@/lib/order-actions";
import {
  getArchiveState,
  getLatestDeliveryNotification,
  getPaymentProofs,
  getQuoteAuditTrail,
  getQuoteDraft,
  getSubmittedDocuments,
} from "@/lib/zona-traductor-data";
import OrderStepper from "@/components/order-workspace/OrderStepper";
import OrderManagementActions from "@/components/order-workspace/OrderManagementActions";
import { getCaseAccrualRollup } from "@/lib/order-case";
import CollaboratorAssignmentPanel from "@/components/CollaboratorAssignmentPanel";
import AssignOrderForm from "@/components/AssignOrderForm";
import ConfirmPaymentButton from "@/components/ConfirmPaymentButton";
import OrderCreditPanel from "@/components/OrderCreditPanel";
import OrderExtendButton from "@/components/OrderExtendButton";
import { isOrderSecured, isCreditAuthorized, creditDaysToDue, isMonthlySecured, periodLabel } from "@/lib/credit-terms";
import { buildDeliveryResendMessage } from "@/lib/notification-templates";
import { getReviewUrl, greetingName, toDeliveryLang } from "@/lib/delivery-message";
import { pendingLavoriEntregas, reviewedFileUrls, translatorFileUrls, unsentLavoriUrls } from "@/lib/delivery-files";
import { resolveBillingPrefill } from "@/lib/delivery-billing";
import OrderDocumentsPanel from "@/components/OrderDocumentsPanel";
import OrderFinancePanel from "@/components/OrderFinancePanel";
import OrderReferralStaffPanel from "@/components/OrderReferralStaffPanel";
import { getReferralStaffView } from "@/lib/referral";
import OrderLifecyclePanel from "@/components/OrderLifecyclePanel";
import OrderWorkflowPanel from "@/components/OrderWorkflowPanel";
import SourceDocumentUpload from "@/components/SourceDocumentUpload";
import DeliveryPanel from "@/components/order-workspace/DeliveryPanel";
import ClientMessageComposer from "@/components/order-workspace/ClientMessageComposer";
import FileThumbnails from "@/components/order-workspace/FileThumbnails";
import TranslationWorkspacePanel from "@/components/TranslationWorkspacePanel";
import LavoriEntregasPanel, { type LavoriEntrega } from "@/components/LavoriEntregasPanel";
import WorkspaceEditor from "@/components/WorkspaceEditor";
import OrderDocumentItems from "@/components/order-workspace/OrderDocumentItems";
import ClientMessagesSection, {
  type ClientMessage,
} from "@/components/order-workspace/ClientMessagesSection";
import { staffFileHref } from "@/lib/blob-hosts";
import { clientFileLink } from "@/lib/file-links";

export const metadata: Metadata = {
  title: "Pedido — Zona traductor",
  robots: { index: false, follow: false },
};

type Params = { params: { reference: string } };

type DocRef = { name: string; url?: string };

function getSourceDocuments(events: any[]): DocRef[] {
  return getSourceDocumentsFromEvents(events);
}

function getDeliveredFiles(order: any): DocRef[] {
  const raw = Array.isArray(order.deliveryFilesJson) ? order.deliveryFilesJson : [];
  const list: DocRef[] = raw
    .filter((f: any) => f && typeof f.url === "string" && f.url.trim())
    .map((f: any, i: number) => ({
      name: String(f.filename || `Traducción ${i + 1}`),
      url: String(f.url),
    }));
  if (list.length === 0) {
    const single = order.finalDeliveryFileUrl || order.translatedFileUrl;
    if (single) list.push({ name: order.finalFilename || "Traducción jurada", url: String(single) });
  }
  return list;
}

// Entregas llegadas por el puente lavori (Fase 2): eventos lavori.entrega_subida.
// "enviada" = su URL ya está en deliveryFilesJson (salió por el carril /delivery).
function getLavoriEntregas(order: any): LavoriEntrega[] {
  const delivered = new Set(
    (Array.isArray(order.deliveryFilesJson) ? order.deliveryFilesJson : []).map((f: any) =>
      String(f?.url || "")
    )
  );
  const revisiones = new Map<string, LavoriEntrega["revision"]>();
  for (const e of [...order.events].reverse()) {
    if (e.type !== "delivery.auto_review") continue;
    const p = (e.payload as any) || {};
    if (!p.attachmentUrl) continue;
    revisiones.set(String(p.attachmentUrl), {
      estado: p.estado,
      avisos: Array.isArray(p.avisos) ? p.avisos.map(String) : [],
      notas: Array.isArray(p.notas) ? p.notas.map(String) : [],
    });
  }
  return order.events
    .filter((e: any) => e.type === "lavori.entrega_subida")
    .map((e: any) => {
      const p = (e.payload as any) || {};
      const url = String(p.attachmentUrl || "");
      return {
        url,
        nombre: String(p.nombre || "traduccion.pdf"),
        miembro: String(p.miembroNombre || p.miembroId || "traductor lavori"),
        fecha: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
        mimeType: p.contentType ? String(p.contentType) : null,
        recogida: p.recogida ? String(p.recogida) : null,
        enviada: delivered.has(url),
        revision: revisiones.get(url) || null,
      };
    })
    .filter((e: LavoriEntrega) => e.url);
}

// Documentos fuente con tipo, para el editor de producción (visor pdf/img/docx).
function getWorkspaceDocuments(events: any[]): { name: string; url?: string; type: string }[] {
  const submitted = events.find((e: any) => e.type === "presupuesto.submitted");
  const submittedFiles = submitted
    ? (Array.isArray((submitted.payload as any)?.files) ? (submitted.payload as any).files : []).map((f: any) => ({
        name: String(f?.name || "Documento"),
        url: f?.url ? String(f.url) : undefined,
        type: String(f?.type || ""),
      }))
    : [];
  const uploaded = events
    .filter((e: any) => e.type === "order.source_document_uploaded")
    .map((e: any) => {
      const p = (e.payload as any) || {};
      return { name: String(p.fileName || "Documento"), url: p.fileUrl ? String(p.fileUrl) : undefined, type: String(p.fileType || "") };
    });
  const seen = new Set<string>();
  return [...uploaded, ...submittedFiles].filter((d) => {
    if (!d.url) return true;
    if (seen.has(d.url)) return false;
    seen.add(d.url);
    return true;
  });
}

function getClientMessages(events: any[]): ClientMessage[] {
  return events
    .filter((e: any) => typeof e.type === "string" && e.type.startsWith("notification."))
    .map((e: any) => {
      const p = (e.payload as any) || {};
      const isSms = e.type.includes("sms") || p.channel === "SMS";
      return {
        id: e.id,
        type: e.type,
        channel: String(p.channel || (isSms ? "SMS" : "EMAIL")),
        subject: p.subject ? String(p.subject) : isSms ? String(e.message || "") : null,
        bodyHtml: p.bodyHtml ? String(p.bodyHtml) : null,
        bodyText: p.bodyText ? String(p.bodyText) : p.body ? String(p.body) : null,
        toEmail: p.toEmail ? String(p.toEmail) : null,
        createdAt: (e.createdAt instanceof Date ? e.createdAt : new Date(e.createdAt)).toISOString(),
      };
    });
}

const PAY_CLS: Record<string, string> = {
  PAID: "bg-[#EEF7F1] text-[#1F6B45]",
};
const DELIVERY_CLS: Record<string, string> = {
  TRADUCIDO: "bg-[#EEF7F1] text-[#1F6B45]",
  EN_PROCESO: "bg-[#F6F7F9] text-[#1A2E4A]",
};

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-20 rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-[#1F2933]">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default async function PedidoWorkspacePage({ params }: Params) {
  const session = await getServerSession(authOptions);
  const sessionEmail = session?.user?.email?.trim().toLowerCase() || null;
  const verifiedCookie = cookies().get(STAFF_OTP_VERIFIED_COOKIE)?.value;
  const verified = readVerifiedOtpToken(verifiedCookie);
  const verifiedEmail = verified?.email && isStaffEmail(verified.email) ? verified.email : null;
  const sessionStaffEmail = sessionEmail && isStaffEmail(sessionEmail) ? sessionEmail : null;

  if (sessionStaffEmail && !verifiedEmail) {
    redirect("/zona-traductor/verificar");
  }
  const email = sessionStaffEmail || verifiedEmail;
  if (!email) redirect("/zona-traductor/verificar");

  const order = await prisma.order.findUnique({
    where: { reference: params.reference },
    include: {
      events: { orderBy: { createdAt: "desc" } },
      collaboratorAssignments: {
        include: { collaborator: { select: { fullName: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
      clientInvoice: { select: { number: true, totalCents: true, status: true, docKind: true, issuedAt: true, dueDate: true, paidAt: true, annulledAt: true } },
      monthlyInvoice: { select: { id: true, number: true, status: true, docKind: true, periodKey: true, issuedAt: true, dueDate: true, paidAt: true, annulledAt: true } },
      quote: { select: { id: true, quoteNumber: true } },
      caso: { select: { id: true, ref: true, urgency: true, neededBy: true } },
      documentItems: { orderBy: { createdAt: "asc" } },
      documentAnalyses: {
        select: { fileName: true, fileUrl: true, mimeType: true, fileSize: true, createdAt: true },
      },
      billing: true,
      shipping: true,
    },
  });
  if (!order) redirect("/zona-traductor");
  const referral = await getReferralStaffView({ id: order.id, quoteId: order.quoteId }).catch(() => ({ issued: null, used: null }));

  const casoDeadline = order.caso ? { urgency: order.caso.urgency, neededBy: order.caso.neededBy } : null;
  const casoDeadlineLine = deadlineLine(casoDeadline);
  const casoUrgent = isUrgentDeadline(casoDeadline);
  const casoPlazoPosterior = Boolean(order.dueDate && casoDeadline?.neededBy && order.dueDate.getTime() >= casoDeadline.neededBy.getTime() + 864e5);

  // Trámite: hermanos de papel sin enviar que irán EN EL MISMO SOBRE que este.
  const caseSiblingsToShip = order.caseRef
    ? (
        await prisma.order.findMany({
          where: { caseRef: order.caseRef, deliveryType: "paper", shippedAt: null, paymentStatus: "PAID", NOT: { id: order.id } },
          select: { reference: true },
          orderBy: { createdAt: "asc" },
        })
      ).map((o) => o.reference)
    : [];

  // Coste del TRÁMITE entero (solo lectura: no alimenta ningún freno — el
  // margen se sigue midiendo por pedido, si no un pedido en pérdidas se
  // escondería detrás de un hermano rentable).
  const caseRollup = order.caseRef ? await getCaseAccrualRollup(order.caseRef) : null;

  // Factura del traductor: devengos de este pedido y facturas de colaborador ya
  // registradas (liquidación de sus devengos o la que llegó por lavori).
  const [orderAccruals, lavoriSupplierInvoices] = await Promise.all([
    prisma.expense.findMany({
      where: { orderReference: order.reference, isAccrual: true },
      select: {
        id: true,
        baseCents: true,
        settledById: true,
        collaborator: { select: { id: true, fullName: true, companyName: true, nif: true, supplierType: true } },
        settledBy: { select: { id: true, supplier: true, supplierInvoiceNumber: true, totalCents: true, attachmentUrl: true, needsReview: true } },
      },
    }),
    prisma.expense.findMany({
      where: {
        category: "colaborador",
        isAccrual: false,
        OR: [{ orderReference: order.reference }, { concept: { contains: `pedido ${order.reference})` } }],
      },
      select: { id: true, supplier: true, supplierInvoiceNumber: true, concept: true, totalCents: true, attachmentUrl: true, needsReview: true, settles: { select: { id: true }, take: 1 } },
    }),
  ]);
  const pendingAccruals = orderAccruals.flatMap((a) =>
    !a.settledById && a.collaborator ? [{ id: a.id, baseCents: a.baseCents, collaborator: a.collaborator }] : []
  );
  const supplierInvoices = [
    ...new Map(
      [
        ...orderAccruals.flatMap((a) => (a.settledBy ? [{ ...a.settledBy, settlesAccruals: true, fromLavori: false }] : [])),
        ...lavoriSupplierInvoices.map(({ settles, concept, ...e }) => ({
          ...e,
          settlesAccruals: settles.length > 0,
          fromLavori: e.needsReview && concept.startsWith("Factura del sobre lavori"),
        })),
      ].map((e) => [
        e.id,
        {
          id: e.id,
          supplier: e.supplier,
          number: e.supplierInvoiceNumber,
          totalCents: e.totalCents,
          attachmentUrl: e.attachmentUrl,
          needsReview: e.needsReview,
          settlesAccruals: e.settlesAccruals,
          fromLavori: e.fromLavori,
        },
      ])
    ).values(),
  ];

  // Carril de crédito: el permiso vive en el CLIENTE; la marca es la factura
  // con vencimiento (lib/credit-terms.ts). "Asegurado" = cobrado o a crédito.
  const creditCustomer = await prisma.customer.findFirst({
    where: { email: { equals: order.clientEmail, mode: "insensitive" } },
    select: {
      creditEnabled: true,
      creditDays: true,
      billingCycle: true,
      name: true,
      companyName: true,
      fiscalName: true,
      nif: true,
      address: true,
      city: true,
      postalCode: true,
      country: true,
    },
  });
  const secured = isOrderSecured(order);
  // Factura AGRUPADA del mes de la que cuelga el pedido (borrador o emitida).
  const monthlyInfo = isMonthlySecured(order.monthlyInvoice)
    ? {
        invoiceId: order.monthlyInvoice!.id,
        periodLabel: periodLabel(order.monthlyInvoice!.periodKey),
        status: order.monthlyInvoice!.status,
        number: order.monthlyInvoice!.number ?? null,
        dueDate: order.monthlyInvoice!.dueDate ? new Date(order.monthlyInvoice!.dueDate).toISOString() : null,
        paidAt: order.monthlyInvoice!.paidAt ? new Date(order.monthlyInvoice!.paidAt).toISOString() : null,
        customerEmail: order.clientEmail,
      }
    : null;
  // Ampliación: documentos que el cliente subió DESPUÉS de pagar y que todavía
  // no han ido a un presupuesto hermano (no hay extension_prepared posterior).
  const paidAtMs = order.paidAt ? new Date(order.paidAt).getTime() : null;
  const lastExtensionMs = order.events
    .filter((e) => e.type === "order.extension_prepared")
    .reduce((m, e) => Math.max(m, new Date(e.createdAt).getTime()), 0);
  const docsAfterPayment =
    paidAtMs === null
      ? 0
      : order.events.filter(
          (e) =>
            e.type === "order.source_document_uploaded" &&
            new Date(e.createdAt).getTime() > paidAtMs &&
            new Date(e.createdAt).getTime() > lastExtensionMs
        ).length;
  const creditInfo = isCreditAuthorized(order.clientInvoice)
    ? {
        invoiceNumber: order.clientInvoice?.number ?? null,
        dueDate: new Date(order.clientInvoice!.dueDate!).toISOString(),
        paidAt: order.clientInvoice?.paidAt ? new Date(order.clientInvoice.paidAt).toISOString() : null,
        daysToDue: creditDaysToDue(order.clientInvoice, new Date()),
      }
    : null;

  const workflowState = getWorkflowState(order);
  const moves = getNextWorkflowStates(workflowState).map((s) => ({ to: s, label: getWorkflowStateLabel(s) }));
  const sourceDocs = getSourceDocuments(order.events);
  const deliveredFiles = getDeliveredFiles(order);
  const lavoriEntregas = getLavoriEntregas(order);
  const messages = getClientMessages(order.events);
  const assignment = order.collaboratorAssignments?.[0] || null;
  const workspaceDocs = getWorkspaceDocuments(order.events);
  const collaboratorDelivery = assignment?.deliveredFileUrl
    ? {
        fileUrl: assignment.deliveredFileUrl,
        filename: assignment.deliveredFilename || "Entrega colaborador",
        deliveredAt: assignment.deliveredAt?.toISOString() || null,
        collaboratorName: assignment.collaborator?.fullName || assignment.collaborator?.email || "colaborador",
      }
    : null;
  const docItems = (order.documentItems || []).map((d: any) => ({
    id: d.id,
    fileName: d.fileName,
    documentType: d.documentType,
    sourceLang: d.sourceLang,
    targetLang: d.targetLang,
    words: d.words,
    quotedCents: d.quotedCents,
    prodStatus: d.prodStatus,
    assignedTo: d.assignedTo,
    fileUrl: d.fileUrl,
    deliveredFileUrl: d.deliveredFileUrl,
  }));
  // Adjudicación de colaborador (antes solo accesible desde Control).
  const collabAssignments = (order.collaboratorAssignments || []).map((a: any) => ({
    id: a.id,
    status: a.status,
    collaboratorId: a.collaboratorId,
    quotedPriceCents: a.quotedPriceCents,
    quotedDeadline: a.quotedDeadline ? new Date(a.quotedDeadline).toISOString() : null,
    collaboratorNotes: a.collaboratorNotes,
    rejectionReason: a.rejectionReason,
    revisionReason: a.revisionReason,
    deliveredFileUrl: a.deliveredFileUrl,
    deliveredFilename: a.deliveredFilename,
    deliveredAt: a.deliveredAt ? new Date(a.deliveredAt).toISOString() : null,
    adminNotes: a.adminNotes,
    collaborator: { fullName: a.collaborator.fullName, email: a.collaborator.email },
  }));

  // Stepper lineal: el backend (lib/order-actions) ya calcula el paso actual y
  // la "siguiente mejor accion". La landing solo lo renderiza — cero logica nueva.
  const orderForActions = { ...order, workflowState } as any;
  const financeSnapshot = getFinanceSnapshot(orderForActions);
  const actionStage = getOrderActionStage(orderForActions, financeSnapshot);
  const nextAction = getNextBestAction(orderForActions, financeSnapshot);
  const gates = getOrderGates(orderForActions, financeSnapshot);

  // La ficha enseña lo que toca en cada etapa: lo demás se pliega, no se borra.
  const isPaidQuoteOrder = Boolean(order.quote) && secured;
  const isDeliveredStage = actionStage === "DELIVERED" || actionStage === "CLOSED";

  // Datos que antes solo montaba la Bandeja: mismos helpers compartidos.
  const paymentProofs = getPaymentProofs(order);
  const submittedDocuments = getSubmittedDocuments(order);
  const quoteDraft = getQuoteDraft(order);
  const quoteAuditTrail = getQuoteAuditTrail(order);
  const deliveryNotification = getLatestDeliveryNotification(order);
  const { isArchived } = getArchiveState(order);
  const dueDateInput = order.dueDate ? order.dueDate.toISOString().split("T")[0] : null;

  // Reenvío manual al cliente (sobre todo leads de WhatsApp con email sintético
  // @whatsapp.local, a los que el email de entrega no llega): un enlace wa.me con
  // las traducciones + el enlace de reseña ya escritos, y la reseña accesible.
  const reviewUrl = getReviewUrl();
  const deliveryLang = toDeliveryLang(order.clientLocale);
  const clientPhoneDigits = (order.clientPhone || "").replace(/\D/g, "");
  const whatsappResendText = buildDeliveryResendMessage({
    reference: order.reference,
    files: deliveredFiles.map((f) => ({ ...f, url: f.url ? clientFileLink(f.url, order.reference, { download: true }) : f.url })),
    reviewUrl,
    name: order.clientName,
    lang: deliveryLang,
    house: !includesFrench(order.langPair),
  });
  // Una factura ya emitida es la verdad fiscal: manda sobre BillingData en el prefill.
  const issuedInvoice =
    order.clientInvoice && order.clientInvoice.status === "ISSUED" && order.clientInvoice.docKind === "invoice"
      ? await prisma.clientInvoice.findUnique({ where: { orderId: order.id } })
      : null;
  const billingPrefill = resolveBillingPrefill({
    billing: issuedInvoice ?? order.billing,
    customer: creditCustomer,
    clientName: order.clientName,
    clientEmail: order.clientEmail,
  });
  const clientMessageSubject =
    deliveredFiles.length > 0
      ? `Tu traducción jurada está lista (pedido ${order.reference})`
      : `Sobre tu pedido ${order.reference}`;

  return (
    <div className="min-h-screen bg-[#F6F7F9]">
      <main className="px-4 py-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Cabecera */}
        <div className="rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm">
          <a href="/zona-traductor" className="text-xs font-semibold text-[#1A2E4A] hover:underline">
            ← Volver a zona traductor
          </a>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-[#1F2933]">
                Pedido <span className="font-mono text-[#1A2E4A]">{order.reference}</span>
              </h1>
              <p className="mt-1 text-sm text-[#1F2933]">
                {order.title} · {order.langPair || "—"} ·{" "}
                {/* La carpeta del cliente era una isla: ningún pedido enlazaba a ella. */}
                <a
                  href={`/zona-traductor/clientes/${encodeURIComponent(order.clientEmail)}`}
                  className="text-[#1A2E4A] hover:underline"
                  title="Abrir la carpeta de este cliente"
                >
                  {order.clientEmail}
                </a>
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              {/* Carpeta del expediente para el Mac / TraduCAT (Juan, 25-ago-2026) */}
              <a
                href={`/api/orders/${encodeURIComponent(order.reference)}/expediente`}
                className="rounded-md border border-[#D5DAE1] bg-[#F6F7F9] px-2 py-1 text-[#1A2E4A] hover:bg-[#F6F7F9]"
                title="ZIP con la carpeta del expediente: originales, traducción, expediente.md y expediente.json"
              >
                ⤓ Descargar expediente
              </a>
              {order.caso && (
                <a
                  href={hrefCaso(order.caso.id)}
                  className="rounded-md border border-[#D5DAE1] bg-[#F6F7F9] px-2 py-1 text-[#1A2E4A] hover:bg-[#F6F7F9]"
                  title="Toda la historia del cliente: entradas, solicitudes, presupuestos y pedido"
                >
                  Ver caso {order.caso.ref}
                </a>
              )}
              {casoDeadlineLine && (
                <span
                  className={`rounded-md border px-2 py-1 ${casoUrgent ? "border-[#F0C9C9] bg-[#FDF2F2] text-[#A12B2B]" : "border-[#D5DAE1] bg-[#F6F7F9] text-[#1F2933]"}`}
                >
                  {casoDeadlineLine}
                  {casoPlazoPosterior && " ⚠ nuestro plazo es posterior"}
                </span>
              )}
              <span className="rounded-md bg-[#F6F7F9] px-2 py-1 text-[#1F2933]">
                {getWorkflowStateLabel(workflowState)}
              </span>
              <span className={`rounded-md px-2 py-1 ${PAY_CLS[order.paymentStatus] || "bg-[#FFF8E6] text-[#7A5A10]"}`}>
                Pago: {order.paymentStatus}
              </span>
              {creditInfo && !creditInfo.paidAt && (
                <span
                  className={`rounded-md px-2 py-1 ${
                    creditInfo.daysToDue !== null && creditInfo.daysToDue < 0
                      ? "bg-[#FDF2F2] text-[#A12B2B]"
                      : "bg-[#F6F7F9] text-[#1A2E4A]"
                  }`}
                  title={`Factura ${creditInfo.invoiceNumber || ""} con vencimiento: se trabaja y entrega antes de cobrar`}
                >
                  Crédito: vence {new Date(creditInfo.dueDate).toLocaleDateString("es-ES")}
                </span>
              )}
              {monthlyInfo && !monthlyInfo.paidAt && (
                <span
                  className={`rounded-md px-2 py-1 ${monthlyInfo.status !== "DRAFT" && monthlyInfo.dueDate && new Date(monthlyInfo.dueDate) < new Date() ? "bg-[#FDF2F2] text-[#A12B2B]" : "bg-[#F6F7F9] text-[#1A2E4A]"}`}
                  title="Cuelga de la factura agrupada del mes: se trabaja y entrega antes de cobrar"
                >
                  {monthlyInfo.status === "DRAFT"
                    ? `Crédito: factura de ${monthlyInfo.periodLabel} (borrador)`
                    : `Crédito: ${monthlyInfo.number} vence ${monthlyInfo.dueDate ? new Date(monthlyInfo.dueDate).toLocaleDateString("es-ES") : "—"}`}
                </span>
              )}
              <span className={`rounded-md px-2 py-1 ${DELIVERY_CLS[order.deliveryState] || "bg-[#F6F7F9] text-[#1F2933]"}`}>
                Entrega: {order.deliveryState}
              </span>
            </div>
          </div>
          <div className="mt-4 grid gap-2 text-xs text-[#1F2933] sm:grid-cols-2 lg:grid-cols-4">
            <p>ETA: <strong className="text-[#1F2933]">{order.dueDate ? new Date(order.dueDate).toLocaleDateString("es-ES") : "—"}</strong></p>
            <p>Importe: <strong className="text-[#1F2933]">{(order.amountCents / 100).toFixed(2)} EUR</strong></p>
            <p>Asignado: <strong className="text-[#1F2933]">{order.assignedTo || assignment?.collaborator?.fullName || "—"}</strong></p>
            <p>Teléfono: <strong className="text-[#1F2933]">{order.clientPhone || "—"}</strong></p>
          </div>
          {order.clientNotes && (
            <div className="mt-3 rounded-xl border border-[#E9D8A6] bg-[#FFF8E6] px-4 py-2.5">
              <p className="text-xs font-semibold text-[#7A5A10]">Observaciones del cliente</p>
              <p className="mt-1 whitespace-pre-line text-sm text-[#1F2933]">{order.clientNotes}</p>
            </div>
          )}
        </div>

        {/* STEPPER lineal: estado del pedido + siguiente paso, todo en un sitio */}
        <OrderStepper stage={actionStage} nextAction={nextAction} />

        {/* Acciones de gestión (antes solo en el Cockpit): avanzar, factura, envío, cobro */}
        <div className="rounded-3xl border border-[#D5DAE1] bg-[#fff] p-5 shadow-sm">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#52606D]">Acciones del pedido</p>
          {caseRollup && caseRollup.orders > 1 && (
            <p className="mb-3 rounded-lg bg-[#F6F7F9] px-3 py-2 text-xs text-[#1F2933]">
              <span className="font-semibold text-[#1A2E4A]">Trámite {order.caseRef}</span> · {caseRollup.orders} pedidos ·
              coste devengado del conjunto{" "}
              <strong className="text-[#1F2933]">{(caseRollup.accrualCents / 100).toFixed(2)} €</strong>
              <span className="ml-1 text-[#52606D]">(el margen se sigue midiendo pedido a pedido)</span>
            </p>
          )}
          <OrderManagementActions
            reference={order.reference}
            clientName={order.clientName || order.clientEmail || "cliente"}
            clientPhone={order.clientPhone}
            amountCents={order.amountCents}
            paymentStatus={order.paymentStatus}
            moves={moves}
            invoice={order.clientInvoice ? { number: order.clientInvoice.number } : null}
            quote={order.quote ? { id: order.quote.id, quoteNumber: order.quote.quoteNumber } : null}
            caseRef={order.caseRef}
            caseSiblingsToShip={caseSiblingsToShip}
            shipment={
              order.shippedAt || order.trackingNumber
                ? {
                    shippedAt: order.shippedAt ? order.shippedAt.toISOString() : null,
                    trackingNumber: order.trackingNumber,
                    courier: order.shippingCourier,
                    trackingUrl: order.trackingUrl,
                    proofUrl: order.shippingProofUrl,
                    proofName: order.shippingProofName,
                  }
                : null
            }
          />
          {secured && (
            <div className="mt-2">
              <OrderExtendButton reference={order.reference} docsAfterPayment={docsAfterPayment} />
            </div>
          )}
          <details className="mt-4 border-t border-[#D5DAE1] pt-3">
            <summary className="cursor-pointer text-xs font-semibold text-[#52606D] hover:text-[#1F2933]">
              Cambiar workflow a otro estado
            </summary>
            <div className="mt-3">
              <OrderWorkflowPanel reference={order.reference} currentState={workflowState} />
            </div>
          </details>
        </div>

        {/* SECCIÓN — Presupuesto. Pedido nacido de presupuesto PAGADO → una línea:
            el editor de presupuestar aquí solo enseñaba totales a 0,00 y un botón
            que reenviaría el presupuesto a un cliente que ya pagó. El editor
            completo sigue disponible (plegado) y para pedidos sin Quote (WhatsApp
            order-first) se muestra como siempre. */}
        {isPaidQuoteOrder ? (
          <section id="presupuesto" className="scroll-mt-20 rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#1F2933]">
                  Presupuesto {order.quote!.quoteNumber}
                </h2>
                <p className="mt-1 text-sm text-[#1F2933]">
                  {(order.amountCents / 100).toFixed(2)} EUR ·{" "}
                  <span className="font-semibold text-[#1F6B45]">pagado</span>
                </p>
              </div>
              <a
                href={`/zona-traductor/presupuestos/${order.quote!.id}`}
                className="rounded-lg border border-[#D5DAE1] px-3 py-1.5 text-xs font-semibold text-[#1A2E4A] hover:bg-[#F6F7F9]"
              >
                Abrir presupuesto →
              </a>
            </div>
            <details className="mt-3 border-t border-[#D5DAE1] pt-3">
              <summary className="cursor-pointer text-xs font-semibold text-[#52606D] hover:text-[#1F2933]">
                Editor de presupuesto del pedido (avanzado — este pedido ya está cobrado)
              </summary>
              <div className="mt-3">
                <OrderDocumentsPanel
                  reference={order.reference}
                  workflowState={workflowState}
                  amountCents={order.amountCents}
                  documents={submittedDocuments}
                  quoteDraft={quoteDraft}
                  quoteAuditTrail={quoteAuditTrail}
                />
              </div>
            </details>
          </section>
        ) : (
          <Section id="presupuesto" title="Presupuesto">
            <OrderDocumentsPanel
              reference={order.reference}
              workflowState={workflowState}
              amountCents={order.amountCents}
              documents={submittedDocuments}
              quoteDraft={quoteDraft}
              quoteAuditTrail={quoteAuditTrail}
            />
          </Section>
        )}

        {/* SECCIÓN — Pago. Pagado por pasarela sin justificantes → una línea
            («Aún no se ha subido comprobante» en un pedido cobrado por Stripe
            confundía). El flujo justificante→cobrada (Bizum/transferencia) sigue
            intacto: si hay comprobantes o falta el cobro, sección completa. */}
        {order.paymentStatus === "PAID" && paymentProofs.length === 0 ? (
          <section id="pago" className="scroll-mt-20 rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-[#1F2933]">Pago</h2>
              <span className="rounded-md bg-[#EEF7F1] px-2 py-1 text-xs font-semibold text-[#1F6B45]">
                Pagado · {order.paymentMethod || "—"}
              </span>
              <span className="text-sm text-[#1F2933]">
                {(order.amountCents / 100).toFixed(2)} EUR
                {order.paidAt ? ` · ${new Date(order.paidAt).toLocaleDateString("es-ES")}` : ""}
              </span>
            </div>
          </section>
        ) : (
        <Section id="pago" title="Pago y comprobantes">
          {order.paymentStatus !== "PAID" && (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <span className="text-sm text-[#1F2933]">Marcar cobrado:</span>
              <ConfirmPaymentButton reference={order.reference} />
            </div>
          )}
          {order.paymentStatus !== "PAID" && !order.billingExcluded && (
            <div className="mb-4">
              <OrderCreditPanel
                reference={order.reference}
                clientName={order.clientName || order.clientEmail}
                amountCents={order.amountCents}
                creditDays={creditCustomer?.creditDays ?? 30}
                creditEnabled={Boolean(creditCustomer?.creditEnabled)}
                billingCycle={creditCustomer?.billingCycle ?? null}
                credit={creditInfo}
                monthly={monthlyInfo}
              />
            </div>
          )}
          {paymentProofs.length === 0 ? (
            <p className="text-sm text-[#52606D]">Aún no se ha subido comprobante.</p>
          ) : (
            <ul className="space-y-2">
              {paymentProofs.map((proof: any, idx: number) => (
                <li
                  key={`${proof.fileUrl}-${idx}`}
                  className="rounded-xl border border-[#D5DAE1] bg-[#F6F7F9] p-3 text-sm text-[#1F2933]"
                >
                  <p className="font-semibold text-[#1F2933]">{proof.fileName || "Comprobante"}</p>
                  {proof.uploadedAt && (
                    <p className="text-xs text-[#52606D]">
                      Subido: {new Date(proof.uploadedAt).toLocaleString("es-ES")}
                    </p>
                  )}
                  <a
                    href={staffFileHref(proof.fileUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex rounded-lg border border-[#D5DAE1] px-2.5 py-1 text-xs font-semibold text-[#1A2E4A] hover:bg-[#F6F7F9]"
                  >
                    Abrir comprobante
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Section>
        )}

        {/* SECCIÓN 1 — Subir / ver traducciones (lo primero: el dolor de "dónde meto la traducción") */}
        {/* SECCIÓN — Producción · Borrador IA (migrado del Workspace), plegable */}
        <section id="produccion" className="scroll-mt-20 rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm">
          <details>
            <summary className="cursor-pointer text-lg font-semibold text-[#1F2933]">Producción · Borrador IA</summary>
            <div className="mt-4">
              <WorkspaceEditor
                reference={order.reference}
                langPair={order.langPair}
                draftContentJson={order.draftContentJson || null}
                draftFileUrl={order.draftFileUrl || null}
                draftFilename={order.draftFilename || null}
                draftGeneratedAt={order.draftGeneratedAt?.toISOString() || null}
                documents={workspaceDocs}
                collaboratorDelivery={collaboratorDelivery}
              />
            </div>
          </details>
        </section>

        <Section id="traduccion" title="Entregar la traducción">
          {pendingLavoriEntregas(order.events, order.deliveryFilesJson).length > 0 && (
            <LavoriEntregasPanel
              entregas={lavoriEntregas.filter((e) =>
                pendingLavoriEntregas(order.events, order.deliveryFilesJson).some((p) => p.url === e.url)
              )}
              paper={order.deliveryType === "paper"}
            />
          )}
          <DeliveryPanel
            reference={order.reference}
            clientEmail={order.clientEmail}
            clientName={greetingName(order.clientName, order.clientEmail)}
            lang={deliveryLang}
            house={!includesFrench(order.langPair)}
            reviewUrl={reviewUrl}
            amountCents={order.amountCents}
            files={deliveredFiles.filter((f) => f.url).map((f) => ({ name: f.name, url: f.url as string }))}
            primaryFileUrl={order.finalDeliveryFileUrl || order.translatedFileUrl || null}
            pendingLavori={pendingLavoriEntregas(order.events, order.deliveryFilesJson)}
            unsentLavoriUrls={unsentLavoriUrls(order.events, order.deliveryFilesJson)}
            paper={order.deliveryType === "paper"}
            translatorUrls={Array.from(
              translatorFileUrls(order.events, (order.collaboratorAssignments || []).map((a: any) => a.deliveredFileUrl))
            )}
            reviewedUrls={Array.from(reviewedFileUrls(order.events))}
            replacedUrls={order.events
              .filter((e: any) => e.type === "delivery.corrected")
              .flatMap((e: any) => (Array.isArray(e.payload?.replaced) ? e.payload.replaced : []))
              .map((f: any) => String(f?.url || ""))
              .filter(Boolean)}
            billing={billingPrefill}
            billingExcluded={order.billingExcluded}
            paymentMethod={order.paymentMethod}
            billingExcludedReason={order.billingExcludedReason}
            hasMonthlyInvoice={Boolean(order.monthlyInvoiceId)}
            invoice={
              order.clientInvoice
                ? {
                    number: order.clientInvoice.number,
                    status: order.clientInvoice.status,
                    docKind: order.clientInvoice.docKind,
                    annulledAt: order.clientInvoice.annulledAt ? new Date(order.clientInvoice.annulledAt).toISOString() : null,
                  }
                : null
            }
            alreadyDelivered={workflowState === "CERRADO" || order.deliveryState === "TRADUCIDO"}
            lastSent={
              deliveryNotification?.sentAt
                ? {
                    sentAt: deliveryNotification.sentAt,
                    toEmail: deliveryNotification.toEmail,
                    invoiceNumber: deliveryNotification.invoiceNumber,
                  }
                : null
            }
            whatsappText={whatsappResendText}
          />
          <div className="mt-4">
          <TranslationWorkspacePanel
            reference={order.reference}
            currentDeliveryState={order.deliveryState}
            currentDueDate={order.dueDate ? order.dueDate.toISOString().split("T")[0] : null}
            existingFileUrl={order.finalDeliveryFileUrl || order.translatedFileUrl || null}
            existingFilename={order.finalFilename || null}
            translatorDeliveredAt={order.translatorDeliveredAt?.toISOString() || null}
            alreadyDelivered={workflowState === "CERRADO" || order.deliveryState === "TRADUCIDO"}
            withoutDelivery
          />
          </div>
        </Section>

        {/* SECCIÓN 2 — Documentos del cliente: UN solo listado (miniaturas +
            desglose por documento con original/traducción/coste) + subida.
            La lista plana duplicada de los mismos archivos se retiró. */}
        <Section id="docs" title="Documentos del cliente">
          {docsAfterPayment > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#E9D8A6] bg-[#FFF8E6] px-4 py-3">
              <p className="text-sm text-[#7A5A10]">
                <strong>{docsAfterPayment} documento{docsAfterPayment === 1 ? "" : "s"}</strong> llegó después del pago. El pedido cobrado no se toca:
                se presupuesta aparte y su pedido se agrupa en el mismo trámite.
              </p>
              <OrderExtendButton reference={order.reference} docsAfterPayment={docsAfterPayment} compact />
            </div>
          )}
          {sourceDocs.length === 0 && docItems.length === 0 ? (
            <p className="text-sm text-[#52606D]">No hay documentos fuente guardados en este pedido.</p>
          ) : (
            <a
              href={`/api/orders/${encodeURIComponent(order.reference)}/expediente?solo=originales`}
              className="inline-flex items-center rounded-md border border-[#D5DAE1] bg-[#F6F7F9] px-3 py-1.5 text-sm font-semibold text-[#1A2E4A] hover:bg-[#F6F7F9]"
            >
              ⤓ Descargar todos los originales (ZIP)
            </a>
          )}
          <FileThumbnails
            files={sourceDocs.filter((d) => d.url).map((d) => ({ name: d.name, url: d.url as string }))}
          />
          <OrderDocumentItems reference={order.reference} items={docItems} />
          <div className="mt-4 border-t border-[#D5DAE1] pt-4">
            <SourceDocumentUpload reference={order.reference} />
          </div>
        </Section>

        {/* SECCIÓN 3 — Traductor: colaborador (broadcast/encargo directo) con la
            asignación manual FR plegada dentro. Antes eran dos secciones que
            competían y el texto libre parecía obligatorio incluso auto-asignado. */}
        <Section id="asignar" title="Traductor">
          {assignment ? (
            <div className="text-sm text-[#1F2933]">
              <p>
                <strong className="text-[#1F2933]">{assignment.collaborator.fullName}</strong> · {assignment.status}
              </p>
              {assignment.deliveredFileUrl && (
                <p className="mt-1">
                  Entrega del colaborador:{" "}
                  <a href={staffFileHref(assignment.deliveredFileUrl)} target="_blank" rel="noopener noreferrer" className="text-[#1A2E4A] hover:underline">
                    {assignment.deliveredFilename || "archivo"}
                  </a>
                </p>
              )}
            </div>
          ) : order.assignedTo ? (
            <p className="text-sm text-[#1F2933]">
              Asignado a <strong className="text-[#1F2933]">{order.assignedTo}</strong>
              {order.dueDate ? ` · fecha límite ${new Date(order.dueDate).toLocaleDateString("es-ES")}` : ""}
            </p>
          ) : (
            <p className="text-sm text-[#52606D]">
              Sin colaborador asignado{" "}
              <span className="text-[#52606D]">(FR lo traduce Juan; otros idiomas se auto-asignan al pago).</span>
            </p>
          )}
          <div className="mt-4">
            <CollaboratorAssignmentPanel reference={order.reference} langPair={order.langPair} assignments={collabAssignments} />
          </div>
          <details className="mt-4 border-t border-[#D5DAE1] pt-3">
            <summary className="cursor-pointer text-xs font-semibold text-[#52606D] hover:text-[#1F2933]">
              Asignación manual y fecha límite (carril FR — avisa al cliente «en proceso»)
            </summary>
            <div className="mt-3">
              <AssignOrderForm
                reference={order.reference}
                currentAssignedTo={order.assignedTo}
                currentDueDate={dueDateInput}
                currentSupplierCostCents={order.supplierCostCents}
              />
            </div>
          </details>
        </Section>

        {/* SECCIÓN 4 — Finanzas. Plegada hasta la entrega (conciliación, IRPF y
            cierre no pintan nada en un pedido recién pagado); los avisos del
            snapshot quedan visibles en el pliegue para no ocultar un margen bajo. */}
        <OrderReferralStaffPanel issued={referral.issued} used={referral.used} orderId={order.id} quoteId={order.quoteId} />
        <section id="finanzas" className="scroll-mt-20 rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm">
          <details open={isDeliveredStage}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-[#1F2933]">Finanzas</h2>
              {!isDeliveredStage && (
                <span className="text-xs text-[#52606D]">
                  conciliación, factura proveedor y cierre — se gestionan al entregar
                </span>
              )}
              {financeSnapshot.warnings.length > 0 && (
                <span className="rounded-md bg-[#FFF8E6] px-2 py-1 text-xs font-semibold text-[#7A5A10]">
                  {financeSnapshot.warnings.length} aviso{financeSnapshot.warnings.length === 1 ? "" : "s"}
                </span>
              )}
            </summary>
            <div className="mt-3">
              <OrderFinancePanel
                reference={order.reference}
                amountCents={order.amountCents}
                snapshot={financeSnapshot}
                pendingAccruals={pendingAccruals}
                supplierInvoices={supplierInvoices}
                canRegisterSupplierInvoice={["ADMIN", "PM"].includes(getStaffRole(email) || "")}
              />
              <p className="mt-3 text-xs">
                <a href="/zona-traductor/facturas" className="font-semibold text-[#1A2E4A] hover:underline">
                  Gestionar facturas →
                </a>
              </p>
            </div>
          </details>
        </section>

        {/* SECCIÓN — Comunicación: UN compositor (email con adjuntos + SMS opcional
            + WhatsApp) y las plantillas copy-first. El segundo formulario y su
            endpoint /send-client-message se retiraron (P2.6). */}
        <Section id="comunicacion" title="Comunicación con el cliente">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#1A2E4A]">
            Escribir al cliente
          </p>
          <div className="mt-3">
            <ClientMessageComposer
              reference={order.reference}
              clientEmail={order.clientEmail}
              clientPhoneDigits={clientPhoneDigits}
              defaultSubject={clientMessageSubject}
              defaultMessage={whatsappResendText}
              hasDeliveryFiles={deliveredFiles.length > 0}
            />
          </div>
        </Section>

        {/* SECCIÓN 5 — Cliente y mensajes (lo que NUNCA se veía) */}
        <Section id="cliente" title="Mensajes enviados al cliente">
          <ClientMessagesSection messages={messages} />
        </Section>

        {/* SECCIÓN — Datos fiscales, envío postal y timeline, plegados por defecto */}
        <section id="datos" className="scroll-mt-20 rounded-3xl border border-[#D5DAE1] bg-[#fff] p-6 shadow-sm">
          <details>
            <summary className="cursor-pointer text-lg font-semibold text-[#1F2933]">Datos y actividad</summary>
            <div className="mt-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[#D5DAE1] bg-[#F6F7F9] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">
                Datos de facturación
              </p>
              {order.billing ? (
                <div className="mt-2 space-y-1 text-sm text-[#1F2933]">
                  <p>Nombre fiscal: <strong className="text-[#1F2933]">{order.billing.fiscalName}</strong></p>
                  <p>NIF: <strong className="text-[#1F2933]">{order.billing.nif}</strong></p>
                  <p>Dirección: {order.billing.address}</p>
                  <p>Ciudad: {order.billing.city} {order.billing.postalCode}</p>
                  <p>País: {order.billing.country}</p>
                  <p>Email: {order.billing.email}</p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-[#52606D]">Sin datos de facturación.</p>
              )}
            </div>
            <div className="rounded-xl border border-[#D5DAE1] bg-[#F6F7F9] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">
                Datos de envío postal
              </p>
              {order.shipping ? (
                <div className="mt-2 space-y-1 text-sm text-[#1F2933]">
                  <p>Nombre: <strong className="text-[#1F2933]">{order.shipping.name}</strong></p>
                  <p>Teléfono: {order.shipping.phone}</p>
                  <p>Dirección: {order.shipping.address}</p>
                  <p>Ciudad: {order.shipping.city} ({order.shipping.province})</p>
                  <p>CP: {order.shipping.postalCode}</p>
                  <p>País: {order.shipping.country}</p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-[#52606D]">Sin datos de envío postal.</p>
              )}
            </div>
          </div>
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#52606D]">
              Timeline de eventos
            </p>
            {order.events.length === 0 ? (
              <p className="mt-2 text-sm text-[#52606D]">Sin eventos registrados.</p>
            ) : (
              <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1">
                {order.events.map((evt: any) => (
                  <li key={evt.id} className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
                    <span className="shrink-0 text-xs text-[#52606D]">
                      {new Date(evt.createdAt).toLocaleString("es-ES")}
                    </span>
                    <span className="font-mono text-xs text-[#52606D]">{evt.type}</span>
                    <span className="text-[#1F2933]">{evt.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
            </div>
          </details>
        </section>

        {/* SECCIÓN final — Control: cerrar/archivar/eliminar + gates */}
        <Section id="control" title="Control">
          <OrderLifecyclePanel
            reference={order.reference}
            isArchived={isArchived}
            canonicalStage={actionStage}
            gates={gates}
            canClose={gates.closeReady}
          />
        </Section>
      </div>
      </main>
    </div>
  );
}
