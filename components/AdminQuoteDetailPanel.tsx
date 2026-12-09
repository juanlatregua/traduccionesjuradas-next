"use client";

import { useMemo, useState } from "react";
import { suggestClientLang } from "@/lib/client-lang";
import { QUOTE_PDF_LANGS, QUOTE_PDF_LANG_LABELS, type QuotePdfLang } from "@/lib/quote-pdf-langs";
import { PAYMENT_LABELS } from "@/lib/payment-labels";
import { QUOTE_LOST_REASONS, QUOTE_LOST_REASON_LABELS, quoteLostReasonLabel } from "@/lib/quote-lost-reasons";
import QuoteDocumentsViewer, { lineDocUrl } from "@/components/QuoteDocumentsViewer";
import { notifyQuoteChanged } from "@/lib/quote-edit-hydrate";
import { staffFileHref } from "@/lib/blob-hosts";

type QuoteLine = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  supplierUnitCost?: number | null;
  lineTotal: number;
  sourceFileUrl?: string | null;
  pageStart?: number | null;
  pageEnd?: number | null;
  verifyReasons?: string[];
};

type QuoteData = {
  id: string;
  quoteNumber: string;
  status: string;
  orders?: { reference: string }[];
  // Carril de crédito: el permiso vive en el cliente (serializeQuote expone customer).
  customer?: {
    isBusiness?: boolean | null;
    creditEnabled?: boolean | null;
    creditDays?: number | null;
    billingCycle?: string | null; // PER_ORDER | MONTHLY (factura agrupada a fin de mes)
    fiscalName?: string | null;
    nif?: string | null;
  } | null;
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  sourceLang: string;
  targetLang: string;
  deliveryTerm?: string | null;
  deliveryType: "DIGITAL_PDF" | "PAPER_SHIP";
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  vatAmount: number;
  total: number;
  validUntil: string;
  sentAt?: string | null;
  paidAt?: string | null;
  deliveredAt?: string | null;
  publicToken: string;
  pdfUrl?: string | null;
  marginPct?: number | null;
  paymentMethods?: string[];
  contactWhatsapp?: string | null;
  pdfLang?: string | null;
  lostReason?: string | null;
  lostReasonNote?: string | null;
  lines: QuoteLine[];
  messageLogs?: Array<{
    id: string;
    channel: string;
    type: string;
    recipient: string;
    subject?: string | null;
    status: string;
    sentAt?: string | null;
    createdAt: string;
  }>;
};

type Props = {
  initialQuote: QuoteData;
};

function formatMoney(value: number) {
  return `${Number(value || 0).toFixed(2)} EUR`;
}

// Estados en los que el editor deja tocar las líneas.
const LINES_EDITABLE = new Set(["DRAFT", "SENT", "OPENED", "ACCEPTED"]);

function statusLabel(status: string) {
  const map: Record<string, string> = {
    DRAFT: "Borrador",
    SENT: "Enviado",
    OPENED: "Abierto",
    ACCEPTED: "Aceptado",
    PAID: "Pagado",
    IN_PROGRESS: "En progreso",
    DELIVERED: "Entregado",
    EXPIRED: "Expirado",
  };
  return map[status] || status;
}

// Transiciones válidas del presupuesto → solo se muestra el siguiente paso real.
const QUOTE_NEXT: Record<string, string[]> = {
  DRAFT: ["SENT"],
  SENT: ["PAID"],
  OPENED: ["PAID"],
  ACCEPTED: ["PAID"],
  PAID: ["IN_PROGRESS", "DELIVERED"],
  IN_PROGRESS: ["DELIVERED"],
  DELIVERED: [],
  EXPIRED: [],
};

export default function AdminQuoteDetailPanel({ initialQuote }: Props) {
  const [quote, setQuote] = useState(initialQuote);
  const [loadingSend, setLoadingSend] = useState(false);
  const [verifyingLine, setVerifyingLine] = useState<string | null>(null);
  const [loadingResend, setLoadingResend] = useState(false);
  const [loadingDeliver, setLoadingDeliver] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [loadingPaid, setLoadingPaid] = useState(false);
  const [showPayPicker, setShowPayPicker] = useState(false);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  // Crédito (Juan, 2-sep-2026): crear el pedido SIN cobro y emitir la factura
  // con vencimiento. Botón con el motivo ya redactado: revisar y pulsar.
  const [showCredit, setShowCredit] = useState(false);
  const [loadingCredit, setLoadingCredit] = useState(false);
  const creditMonthly = String(initialQuote.customer?.billingCycle || "").toUpperCase() === "MONTHLY";
  const [creditReason, setCreditReason] = useState(
    creditMonthly
      ? "Cliente de crédito con factura agrupada a fin de mes: se trabaja y se entrega, el pedido entra en la factura del mes."
      : `Cliente de crédito: se trabaja y se entrega, cobro a ${initialQuote.customer?.creditDays || 30} días contra factura.`
  );
  const [creditDueDate, setCreditDueDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + Math.max(1, Math.min(90, initialQuote.customer?.creditDays || 30)));
    return d.toISOString().slice(0, 10);
  });
  const [payMethod, setPayMethod] = useState<"BIZUM" | "STRIPE" | "TRANSFER">(() => {
    const m = initialQuote.paymentMethods || [];
    if (m.some((x) => x.startsWith("bizum"))) return "BIZUM";
    if (m.some((x) => x === "bbva" || x === "openbank" || x === "sabadell")) return "TRANSFER";
    return "BIZUM";
  });
  // Acuse pegado a los botones (petición Juan 21-ago: "mensaje enviado arriba,
  // más claro que abajo, y luego enviar otro mensaje"). Misma lección del
  // 12-ago: acción sin acuse visible = acción que parece no haber pasado.
  const [ack, setAck] = useState<{ kind: "ok" | "error"; text: string; at: Date } | null>(null);
  const setMessage = (text: string | null, kind: "ok" | "error" = "ok") =>
    setAck(text ? { kind, text, at: new Date() } : null);
  const [whatsText, setWhatsText] = useState<string>("");
  const [emailPreview, setEmailPreview] = useState<{ subject: string; html: string; body: string } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewEdited, setPreviewEdited] = useState(false);
  const [aiInstruction, setAiInstruction] = useState("");
  const [pdfLang, setPdfLang] = useState<string>(initialQuote.pdfLang || "es");
  const [pdfLangSaving, setPdfLangSaving] = useState(false);
  // "No aceptado" (Juan 22-ago): el staff cierra el presupuesto como perdido con
  // motivo, sin esperar a que caduque ni a que el cliente lo diga en /q/[token].
  const [lostOpen, setLostOpen] = useState(false);
  const [lostReason, setLostReason] = useState<string>("PRICE");
  const [lostNote, setLostNote] = useState("");
  const [loadingLost, setLoadingLost] = useState(false);

  async function changePdfLang(lang: string) {
    const prev = pdfLang;
    setPdfLang(lang);
    setPdfLangSaving(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/pdf-lang`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo cambiar el idioma.");
      setQuote((q) => ({ ...q, pdfLang: lang }));
      notifyQuoteChanged(quote.id);
      setMessage(`PDF del presupuesto en ${QUOTE_PDF_LANG_LABELS[lang as QuotePdfLang] || lang}: se regenera al previsualizar, confirmar o reenviar.`);
    } catch (err: any) {
      setPdfLang(prev);
      setMessage(err?.message || "No se pudo cambiar el idioma.", "error");
    } finally {
      setPdfLangSaving(false);
    }
  }
  const [aiLoading, setAiLoading] = useState(false);

  // Sin texto del cliente en el panel: solo teléfono y email (prefijo / TLD).
  const langSuggestion = useMemo(
    () => suggestClientLang({ phone: quote.customerPhone, email: quote.customerEmail }),
    [quote.customerPhone, quote.customerEmail]
  );
  const waPhone = useMemo(() => {
    const digits = String(quote.customerPhone || "").replace(/\D/g, "");
    return digits ? (digits.length === 9 ? `34${digits}` : digits) : "";
  }, [quote.customerPhone]);

  const payUrl = useMemo(() => {
    const baseUrl = (typeof window !== "undefined" && window.location.origin) || "https://www.traduccionesjuradas.net";
    return `${baseUrl}/q/${quote.publicToken}`;
  }, [quote.publicToken]);

  // Mensaje para el cliente (WhatsApp). Usa EXACTAMENTE los métodos de pago
  // elegidos en el presupuesto (Bizum 607/654, BBVA/Openbank…) vía PAYMENT_LABELS,
  // la misma fuente que el PDF — nada hardcodeado.
  const waMsg = useMemo(() => {
    const PAY = quote.paymentMethods && quote.paymentMethods.length ? quote.paymentMethods : ["sabadell", "bizum654"];
    const firstName = (quote.customerName || "").trim().split(/\s+/)[0] || "";
    // Trato de usted, un solo enlace (la página ofrece tarjeta y Bizum) y las demás vías debajo.
    // Firma: Juan si el par lleva francés; si no, «el equipo» (feedback 1-dic).
    const manual = PAY.filter((m) => PAYMENT_LABELS[m]);
    const first = payMethod === "BIZUM" ? manual.filter((m) => m.startsWith("bizum")) : payMethod === "TRANSFER" ? manual.filter((m) => !m.startsWith("bizum")) : [];
    const others = [...first, ...manual.filter((m) => !first.includes(m))].map((m) => `• ${PAYMENT_LABELS[m]}`);
    const dn = (() => {
      try {
        return new Intl.DisplayNames(["es"], { type: "language" });
      } catch {
        return null;
      }
    })();
    const lang = (c: string) => (/^[a-z]{2,3}$/i.test(c || "") && dn?.of(c.toLowerCase())) || "";
    const pair = lang(quote.sourceLang) && lang(quote.targetLang) ? `${lang(quote.sourceLang)} → ${lang(quote.targetLang)}` : "";
    const term = (quote.deliveryTerm || "").trim();
    const total = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(Number(quote.total || 0));
    const fr = [quote.sourceLang, quote.targetLang].some((c) => (c || "").toLowerCase() === "fr");
    return [
      `Hola${firstName ? ` ${firstName}` : ""}: le envío el presupuesto ${quote.quoteNumber} de su traducción jurada${pair ? ` (${pair})` : ""}: ${total} (IVA incluido)${term ? `, ${term.charAt(0).toLowerCase()}${term.slice(1)}` : ""}.`,
      ``,
      `👉 Ver y pagar con tarjeta o Bizum: ${payUrl}`,
      ...(others.length ? [``, `También puede pagar (titular HBTJ Consultores Lingüísticos S.L.):`, ...others] : []),
      ``,
      `¿Para qué fecha la necesita? Así se la dejamos lista a tiempo.`,
      ``,
      `Un saludo,`,
      fr ? `Juan Silva` : `El equipo de Traducciones Juradas`,
    ].join("\n");
  }, [payMethod, quote.paymentMethods, quote.customerName, quote.quoteNumber, quote.total, quote.sourceLang, quote.targetLang, quote.deliveryTerm, payUrl]);

  async function reloadQuote() {
    const res = await fetch(`/api/quotes/${quote.id}`, { cache: "no-store" });
    const data = await res.json();
    if (res.ok && data?.ok && data.quote) {
      setQuote(data.quote);
    }
    notifyQuoteChanged(quote.id);
  }

  async function handlePreviewEmail() {
    setLoadingPreview(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/email-preview?template=PAY_LINK`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo cargar preview de email.");
      setEmailPreview(data.preview);
      setPreviewEdited(false);
    } catch (err: any) {
      setMessage(err?.message || "No se pudo cargar preview de email.", "error");
    } finally {
      setLoadingPreview(false);
    }
  }

  // Ajuste IA del email cargado en el preview: reescribe asunto+cuerpo con el
  // contexto real del presupuesto. Solo cambia el texto en pantalla.
  async function handleImproveWithAi() {
    if (!emailPreview) return;
    setAiLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/email-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: emailPreview.subject,
          body: emailPreview.body,
          instruction: aiInstruction,
          quoteId: quote.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo ajustar con IA.");
      setEmailPreview({ ...emailPreview, subject: data.draft.subject, body: data.draft.body });
      setPreviewEdited(true);
      setMessage("Borrador ajustado con IA. Revísalo: se usará al confirmar y enviar.");
    } catch (err: any) {
      setMessage(err?.message || "No se pudo ajustar con IA.", "error");
    } finally {
      setAiLoading(false);
    }
  }

  async function handleFinalizeSend(skipEmail = false, overrideLowMargin = false) {
    setLoadingSend(true);
    setMessage(null);
    try {
      // Si el staff editó el preview (a mano o con IA), ese texto sustituye a
      // la plantilla estándar en el envío; si no, el backend usa la de siempre.
      const customCopy =
        previewEdited && emailPreview
          ? { subject: emailPreview.subject, body: emailPreview.body }
          : {};
      const res = await fetch(`/api/quotes/${quote.id}/finalize-send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skipEmail, ...(overrideLowMargin ? { overrideLowMargin: true } : {}), ...customCopy }),
      });
      const data = await res.json();
      // Freno de margen: el servidor NO envía por debajo del suelo. Solo sale si
      // el staff lo confirma aquí, y entonces avisa por email + SMS.
      if (res.status === 409 && (data?.code === "MARGEN_INSUFICIENTE" || data?.code === "CANAL_SIN_VERIFICAR")) {
        setLoadingSend(false);
        const titulo = data.code === "CANAL_SIN_VERIFICAR" ? "FRENO DE CANAL — sin precio verificado del traductor" : "FRENO DE MARGEN — por debajo del suelo";
        const go = window.confirm(
          `${titulo}:\n\n${String(data.error || "").replace(/^(MARGEN_INSUFICIENTE|CANAL_SIN_VERIFICAR): /, "")}\n\n¿Enviarlo igualmente? (se avisará por email y SMS)`
        );
        if (go) {
          // Reintento FUERA de este try: si se llama aquí dentro, el finally del
          // invocador apaga loadingSend mientras el reenvío con override corre.
          setTimeout(() => void handleFinalizeSend(skipEmail, true), 0);
          return;
        }
        setMessage(
          data.code === "CANAL_SIN_VERIFICAR"
            ? "Envío frenado: pide el precio al traductor por lavori antes de enviar."
            : "Envío frenado por margen insuficiente. Ajusta precio o coste.",
          "error"
        );
        return;
      }
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo generar el presupuesto.");
      setWhatsText(String(data.whatsappText || ""));
      setMessage(
        data.emailSent
          ? `Email enviado a ${quote.customerEmail}`
          : "Presupuesto generado (sin email). Descarga el PDF o mándale el mensaje de WhatsApp de abajo."
      );
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo generar el presupuesto.", "error");
    } finally {
      setLoadingSend(false);
    }
  }

  async function handleVerifyLine(lineId: string) {
    setVerifyingLine(lineId);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/lines/${lineId}/verify`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo marcar como verificada.");
      setQuote((q) => ({ ...q, lines: q.lines.map((l) => (l.id === lineId ? { ...l, verifyReasons: [] } : l)) }));
      setMessage("Línea verificada.");
    } catch (err: any) {
      setMessage(err?.message || "No se pudo marcar como verificada.", "error");
    } finally {
      setVerifyingLine(null);
    }
  }

  function downloadPdf() {
    window.open(staffFileHref(quote.pdfUrl) || `/api/quotes/${quote.id}/preview-pdf`, "_blank");
  }

  async function handleResend() {
    setLoadingResend(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/resend`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo reenviar.");
      setWhatsText(String(data.whatsappText || ""));
      setMessage(`Email reenviado a ${quote.customerEmail}`);
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo reenviar.", "error");
    } finally {
      setLoadingResend(false);
    }
  }

  async function markDelivered() {
    setLoadingDeliver(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/mark-delivered`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo marcar como entregado.");
      setMessage("Presupuesto marcado como entregado.");
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo marcar como entregado.", "error");
    } finally {
      setLoadingDeliver(false);
    }
  }

  async function markLost() {
    setLoadingLost(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/mark-lost`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: lostReason, note: lostNote.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo marcar como no aceptado.");
      setLostOpen(false);
      setMessage(`Presupuesto marcado como NO ACEPTADO (${quoteLostReasonLabel(lostReason)}).`);
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo marcar como no aceptado.", "error");
    } finally {
      setLoadingLost(false);
    }
  }

  // Al abrir wa.me se registra el envío (DRAFT→SENT): sin esto es imposible
  // saber en BD qué WhatsApps salieron de verdad (medida 3, funnel 24-ago).
  // Fire-and-forget: el clic ya está navegando a WhatsApp.
  function markWhatsAppSent() {
    fetch(`/api/quotes/${quote.id}/whatsapp-sent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: waMsg }),
    }).catch(() => {});
  }

  async function markInProgress() {
    setLoadingProgress(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/mark-in-progress`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo marcar en progreso.");
      setMessage("Presupuesto marcado en progreso.");
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo marcar en progreso.", "error");
    } finally {
      setLoadingProgress(false);
    }
  }

  // Elección EXPLÍCITA del método (incidente 24-ago, quote 2026-00085): antes
  // era un window.confirm donde "Cancelar" significaba TRANSFERENCIA — cerrar
  // el diálogo con Esc registraba un pago sin querer y disparaba el puente.
  async function markPaidManual(method: "BIZUM" | "TRANSFER") {
    setShowPayPicker(false);
    setLoadingPaid(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/mark-paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo registrar el pago.");
      setMessage(
        data.orderReference
          ? `Pago ${method} registrado. Pedido de producción ${data.orderReference} creado.`
          : `Pago ${method} registrado. Pedido de producción creado.`
      );
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo registrar el pago.", "error");
    } finally {
      setLoadingPaid(false);
    }
  }

  async function authorizeCredit() {
    setLoadingCredit(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/authorize-credit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: creditReason, dueDate: creditDueDate, confirm: true }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo autorizar el crédito.");
      setShowCredit(false);
      setMessage(
        data.monthly
          ? `A crédito: pedido ${data.orderReference} ${data.createdOrder ? "creado" : "ya existía"} · irá en la factura agrupada de ${data.monthly.periodLabel} (se emite a fin de mes desde la ficha del cliente). Ya puedes traducir y entregar.`
          : `A crédito: pedido ${data.orderReference} ${data.createdOrder ? "creado" : "ya existía"} · factura ${data.invoiceNumber || "(sin nº)"} vence ${new Date(data.dueDate).toLocaleDateString("es-ES")}. Ya puedes traducir y entregar; el enlace de pago sigue vivo.`
      );
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo autorizar el crédito.", "error");
    } finally {
      setLoadingCredit(false);
    }
  }

  async function sendPaidReceipt() {
    setLoadingReceipt(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/send-paid-receipt`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No se pudo enviar el recibo.");
      setMessage(`Recibo PAGADO enviado a ${quote.customerEmail}`);
      await reloadQuote();
    } catch (err: any) {
      setMessage(err?.message || "No se pudo enviar el recibo.", "error");
    } finally {
      setLoadingReceipt(false);
    }
  }

  async function copyText(value: string, okMessage: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(okMessage);
    } catch {
      setMessage("No se pudo copiar automáticamente.", "error");
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Presupuesto {quote.quoteNumber}</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {quote.customerName} · {quote.sourceLang} → {quote.targetLang}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Estado:{" "}
          <strong>
            {quote.status === "EXPIRED" && quote.lostReason
              ? `No aceptado · ${quoteLostReasonLabel(quote.lostReason)}${quote.lostReasonNote ? ` (${quote.lostReasonNote})` : ""}`
              : statusLabel(quote.status)}
          </strong>{" "}
          · Email: <strong>{quote.customerEmail}</strong>
        </p>
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <p className="font-semibold uppercase tracking-wide text-slate-500">Timeline</p>
          <p className="mt-1">
            Enviado: {quote.sentAt ? new Date(quote.sentAt).toLocaleString("es-ES") : "—"}
          </p>
          <p>Pagado: {quote.paidAt ? new Date(quote.paidAt).toLocaleString("es-ES") : "—"}</p>
          <p>Entregado: {quote.deliveredAt ? new Date(quote.deliveredAt).toLocaleString("es-ES") : "—"}</p>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Subtotal</p>
            <p className="text-sm font-semibold text-slate-900">{formatMoney(quote.subtotal)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Descuento</p>
            <p className="text-sm font-semibold text-slate-900">- {formatMoney(quote.discountAmount)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Envío</p>
            <p className="text-sm font-semibold text-slate-900">{formatMoney(quote.shippingAmount)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Total</p>
            <p className="text-sm font-semibold text-slate-900">{formatMoney(quote.total)}</p>
          </div>
        </div>

        {ack && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
              ack.kind === "ok"
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-red-300 bg-red-50 text-red-800"
            }`}
          >
            <p className="text-sm font-semibold">
              {ack.kind === "ok" ? "✓ " : "✕ "}
              {ack.text}
              <span className="ml-2 font-normal opacity-70">
                · {ack.at.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </p>
            {ack.kind === "ok" && !["DELIVERED", "EXPIRED"].includes(quote.status) && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700/80">
                  Enviar otro mensaje
                </span>
                {!["PAID", "IN_PROGRESS"].includes(quote.status) && (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={loadingResend}
                    className="rounded-lg border border-emerald-500/40 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    {loadingResend ? "Reenviando..." : "Reenviar email"}
                  </button>
                )}
                {waPhone && (
                  <a
                    href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={markWhatsAppSent}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    WhatsApp al cliente
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => copyText(payUrl, "Enlace de pago copiado.")}
                  className="rounded-lg border border-emerald-500/40 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Copiar pay URL
                </button>
              </div>
            )}
          </div>
        )}

        {!["PAID", "IN_PROGRESS", "DELIVERED", "EXPIRED"].includes(quote.status) && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-xs font-semibold text-slate-700">Idioma del cliente (PDF y página de pago):</span>
            {QUOTE_PDF_LANGS.map((l) => (
              <button
                key={l}
                type="button"
                disabled={pdfLangSaving || l === pdfLang}
                onClick={() => changePdfLang(l)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  l === pdfLang
                    ? "bg-slate-900 text-white"
                    : "border border-slate-300 bg-white text-slate-700 hover:border-slate-500 disabled:opacity-60"
                }`}
              >
                {QUOTE_PDF_LANG_LABELS[l]}
              </button>
            ))}
            {langSuggestion && langSuggestion.lang !== pdfLang && (
              <button
                type="button"
                disabled={pdfLangSaving}
                onClick={() => changePdfLang(langSuggestion.lang)}
                className="text-[11px] text-slate-500 underline decoration-dotted hover:text-slate-800 disabled:opacity-60"
              >
                Sugerido: {QUOTE_PDF_LANG_LABELS[langSuggestion.lang]} ({langSuggestion.reason})
              </button>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {(quote.orders || []).map((o: any) => (
            <a
              key={o.reference}
              href={`/zona-traductor/pedido/${o.reference}`}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Abrir pedido {o.reference} →
            </a>
          ))}
          {!["PAID", "IN_PROGRESS", "DELIVERED", "EXPIRED"].includes(quote.status) && (
            <>
              <button
                type="button"
                onClick={() => handleFinalizeSend(false)}
                disabled={loadingSend}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {loadingSend ? "Generando..." : "Confirmar y enviar por email"}
              </button>
              <button
                type="button"
                onClick={() => handleFinalizeSend(true)}
                disabled={loadingSend}
                className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-60"
              >
                {loadingSend ? "Generando..." : "Generar (lo envío yo)"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={downloadPdf}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Descargar PDF
          </button>
          <button
            type="button"
            onClick={() => copyText(payUrl, "Enlace de pago copiado.")}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Copiar pay URL
          </button>
          {["DRAFT", "SENT", "OPENED", "ACCEPTED"].includes(quote.status) && !lostOpen && (
            <button
              type="button"
              onClick={() => setLostOpen(true)}
              className="rounded-xl border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
              title="Cerrar como perdido con motivo: deja de recibir recordatorios y entra en el digest"
            >
              No aceptado
            </button>
          )}
          {lostOpen && (
            <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-rose-700">No aceptado por</span>
              <select
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                className="rounded-lg border border-rose-300 bg-white px-2 py-1.5 text-sm text-slate-800"
              >
                {QUOTE_LOST_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {QUOTE_LOST_REASON_LABELS[r]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={lostNote}
                onChange={(e) => setLostNote(e.target.value)}
                maxLength={500}
                placeholder="Nota (opcional)"
                className="min-w-[12rem] flex-1 rounded-lg border border-rose-300 bg-white px-2 py-1.5 text-sm text-slate-800"
              />
              <button
                type="button"
                onClick={markLost}
                disabled={loadingLost}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
              >
                {loadingLost ? "Guardando..." : "Confirmar"}
              </button>
              <button
                type="button"
                onClick={() => setLostOpen(false)}
                disabled={loadingLost}
                className="text-sm font-semibold text-slate-600 hover:underline"
              >
                Cancelar
              </button>
            </div>
          )}
          {!["PAID", "IN_PROGRESS", "DELIVERED", "EXPIRED"].includes(quote.status) && (
            <button
              type="button"
              onClick={handleResend}
              disabled={loadingResend}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingResend ? "Reenviando..." : "Reenviar email"}
            </button>
          )}
          {["PAID", "IN_PROGRESS", "DELIVERED"].includes(quote.status) && (
            <button
              type="button"
              onClick={sendPaidReceipt}
              disabled={loadingReceipt}
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            >
              {loadingReceipt ? "Enviando..." : "Enviar recibo PAGADO"}
            </button>
          )}
          {(QUOTE_NEXT[quote.status] || []).includes("PAID") &&
            (showPayPicker ? (
              <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-2 py-1">
                <span className="text-xs font-semibold text-emerald-800">He recibido:</span>
                <button
                  type="button"
                  onClick={() => markPaidManual("TRANSFER")}
                  disabled={loadingPaid}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  ✓ Transferencia
                </button>
                <button
                  type="button"
                  onClick={() => markPaidManual("BIZUM")}
                  disabled={loadingPaid}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  ✓ Bizum
                </button>
                <button
                  type="button"
                  onClick={() => setShowPayPicker(false)}
                  className="rounded-lg px-2 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  Cerrar sin registrar
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowPayPicker(true)}
                disabled={loadingPaid}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
              >
                {loadingPaid ? "Registrando..." : "Marcar pagado (Bizum/transfer)"}
              </button>
            ))}
          {(QUOTE_NEXT[quote.status] || []).includes("PAID") &&
            !(quote.orders || []).length &&
            (quote.customer?.creditEnabled ? (
              showCredit ? (
                <span className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-violet-300 bg-violet-50 px-2 py-1">
                  <input
                    value={creditReason}
                    onChange={(e) => setCreditReason(e.target.value)}
                    className="w-72 rounded-lg border border-violet-200 bg-white px-2 py-1 text-xs text-slate-800"
                    placeholder="Motivo (mín. 10 caracteres)"
                  />
                  {!creditMonthly && (
                    <label className="text-xs text-violet-900">
                      vence{" "}
                      <input
                        type="date"
                        value={creditDueDate}
                        onChange={(e) => setCreditDueDate(e.target.value)}
                        className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-xs text-slate-800"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={authorizeCredit}
                    disabled={loadingCredit || creditReason.trim().length < 10}
                    className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                  >
                    {loadingCredit
                      ? "Autorizando…"
                      : creditMonthly
                        ? `✓ Crear pedido → factura del mes (${formatMoney(quote.total)})`
                        : `✓ Crear pedido y emitir factura (${formatMoney(quote.total)})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCredit(false)}
                    className="rounded-lg px-2 py-1.5 text-xs font-medium text-violet-900 hover:bg-violet-100"
                  >
                    Cancelar
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCredit(true)}
                  disabled={loadingCredit}
                  title={
                    creditMonthly
                      ? "Crea el pedido sin cobro y lo mete en la factura agrupada del mes: se puede traducir y entregar ya"
                      : "Crea el pedido sin cobro y emite la factura con vencimiento: se puede traducir y entregar ya"
                  }
                  className="rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60"
                >
                  {creditMonthly ? "Trabajar a crédito (factura a fin de mes)" : "Trabajar a crédito (entregar antes de cobrar)"}
                </button>
              )
            ) : (
              // Antes solo avisaba si la ficha era B2B: a un cliente sin marcar
              // (caso Marbella Translators, 4-sep) no salía NADA y no se sabía
              // por qué faltaba el botón. Ahora siempre dice dónde activarlo.
              <a
                href={`/zona-traductor/clientes/${encodeURIComponent(quote.customerEmail)}`}
                className="self-center text-xs text-slate-500 underline decoration-dotted hover:text-violet-700"
                title="Para trabajar y entregar antes de cobrar: activa «Cliente de crédito» en la ficha y rellena razón social y NIF"
              >
                {quote.customer
                  ? "Sin crédito · actívalo en la ficha del cliente (y pon razón social + NIF)"
                  : "Sin ficha de cliente · créala para poder trabajar a crédito"}
              </a>
            ))}
          {(QUOTE_NEXT[quote.status] || []).includes("IN_PROGRESS") && (
            <button
              type="button"
              onClick={markInProgress}
              disabled={loadingProgress}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingProgress ? "Guardando..." : "Marcar en progreso"}
            </button>
          )}
          {(QUOTE_NEXT[quote.status] || []).includes("DELIVERED") && (
            <button
              type="button"
              onClick={markDelivered}
              disabled={loadingDeliver}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingDeliver ? "Guardando..." : "Marcar entregado"}
            </button>
          )}
          <a
            href={`/q/${quote.publicToken}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-emerald-500/40 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            Abrir enlace público
          </a>
        </div>

        {whatsText && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Mensaje para el cliente</p>
              <div className="flex gap-1" role="group" aria-label="Método de pago">
                {(["BIZUM", "STRIPE", "TRANSFER"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      payMethod === m
                        ? "bg-emerald-600 text-white"
                        : "border border-emerald-500/40 text-emerald-800 hover:bg-emerald-100"
                    }`}
                  >
                    {m === "BIZUM" ? "Bizum" : m === "STRIPE" ? "Tarjeta (link)" : "Transferencia"}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-emerald-900">{waMsg}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {waPhone && (
                <a
                  href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={markWhatsAppSent}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Enviar por WhatsApp al cliente
                </a>
              )}
              <button
                type="button"
                onClick={() => copyText(waMsg, "Mensaje copiado.")}
                className="rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Copiar mensaje
              </button>
            </div>
          </div>
        )}
      </div>

      {quote.lines.some((l) => l.sourceFileUrl) && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <QuoteDocumentsViewer lines={quote.lines} title="Documentos del cliente" />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Preview PDF</h2>
            <span className="text-xs text-slate-600">
              {QUOTE_PDF_LANG_LABELS[pdfLang as QuotePdfLang] || pdfLang}
            </span>
            <a
              href={`/api/quotes/${quote.id}/preview-pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Abrir completo
            </a>
          </div>
          <iframe
            src={`/api/quotes/${quote.id}/preview-pdf`}
            title="Preview PDF presupuesto"
            className="mt-3 h-72 w-full rounded-xl border border-slate-200"
          />
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Preview Email</h2>
            <button
              type="button"
              onClick={handlePreviewEmail}
              disabled={loadingPreview}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingPreview ? "Cargando..." : "Cargar preview"}
            </button>
          </div>
          {!emailPreview ? (
            <p className="mt-3 text-sm text-slate-600">
              Pulsa “Cargar preview” para ver y editar el asunto y el cuerpo antes de enviar.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              <p className="text-xs uppercase tracking-wide text-slate-500">Asunto (editable)</p>
              <input
                value={emailPreview.subject}
                onChange={(e) => {
                  setEmailPreview({ ...emailPreview, subject: e.target.value });
                  setPreviewEdited(true);
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"
              />
              <p className="pt-2 text-xs uppercase tracking-wide text-slate-500">Cuerpo (editable)</p>
              <textarea
                value={emailPreview.body}
                onChange={(e) => {
                  setEmailPreview({ ...emailPreview, body: e.target.value });
                  setPreviewEdited(true);
                }}
                rows={10}
                className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={aiInstruction}
                  onChange={(e) => setAiInstruction(e.target.value)}
                  placeholder="Instrucción IA (opcional): ej. responde a sus preguntas sobre validez del PDF"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800"
                />
                <button
                  type="button"
                  onClick={handleImproveWithAi}
                  disabled={aiLoading}
                  title="Reescribe asunto y cuerpo con IA usando los datos del presupuesto. No envía nada."
                  className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                >
                  {aiLoading ? "Generando…" : "Ajustar con IA"}
                </button>
              </div>
              <p className="text-xs text-slate-500">
                {previewEdited
                  ? "Texto editado: al pulsar «Confirmar y enviar por email» se envía ESTE texto en lugar de la plantilla."
                  : "Sin cambios: se enviará la plantilla estándar de siempre."}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Líneas</h2>
          {LINES_EDITABLE.has(quote.status) && (
            <a
              href={`/zona-traductor/presupuestos/${quote.id}/editar?nuevaLinea=1`}
              className="rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              + Añadir línea
            </a>
          )}
        </div>
        {quote.lines.some((l) => l.verifyReasons?.length) && (
          <p role="status" className="mt-3 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <strong>{quote.lines.filter((l) => l.verifyReasons?.length).length} línea(s) por verificar.</strong> Este presupuesto no sale solo: comprueba cada duda y pulsa «Verificado», o revísalo todo y pulsa Enviar (enviar tú lo da por verificado).
          </p>
        )}
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="px-3 py-2">Descripción</th>
                <th className="px-3 py-2 text-right">Cant.</th>
                <th className="px-3 py-2 text-right">P. unitario</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {quote.lines.map((line) => (
                <tr key={line.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    {line.description}
                    {line.sourceFileUrl && (
                      <span className="ml-2 whitespace-nowrap text-[11px]">
                        <a href={lineDocUrl(line)!} target="_blank" rel="noopener noreferrer" className="text-bleu hover:underline">ver PDF</a>
                        <span className="text-slate-400"> · </span>
                        <a href={lineDocUrl(line, { download: true })!} className="text-bleu hover:underline">descargar</a>
                      </span>
                    )}
                    {!!line.verifyReasons?.length && (
                      <div className="mt-1 rounded-lg border border-amber-400 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
                        <p className="font-semibold">⚠ Por verificar</p>
                        <ul className="list-disc pl-4">
                          {line.verifyReasons.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                        <button
                          type="button"
                          onClick={() => void handleVerifyLine(line.id)}
                          disabled={verifyingLine !== null}
                          aria-busy={verifyingLine === line.id}
                          aria-label={`Marcar como verificada la línea «${line.description}»`}
                          className="mt-1.5 rounded-md bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900 disabled:opacity-60"
                        >
                          {verifyingLine === line.id ? "Verificando…" : "Verificado"}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">{line.quantity}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(line.unitPrice)}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(line.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {(quote.marginPct != null || quote.lines.some((l) => l.supplierUnitCost != null)) && (
          <div className="mt-3 rounded-xl border border-dashed border-amber-300 bg-amber-50 p-3 text-xs text-slate-700">
            <p className="font-semibold text-amber-700">Desglose interno · no aparece en el presupuesto del cliente</p>
            <table className="mt-2 w-full text-left">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1">Concepto</th>
                  <th className="py-1 text-right">Coste traductor</th>
                  <th className="py-1 text-right">Precio cliente</th>
                </tr>
              </thead>
              <tbody>
                {quote.lines.map((line) => (
                  <tr key={`int-${line.id}`} className="border-t border-amber-100">
                    <td className="py-1">{line.description}</td>
                    <td className="py-1 text-right">{line.supplierUnitCost != null ? formatMoney(line.supplierUnitCost) : "—"}</td>
                    <td className="py-1 text-right">{formatMoney(line.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2">
              Margen aplicado: <strong>{quote.marginPct != null ? `${quote.marginPct}%` : "—"}</strong>
            </p>
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Mensajes y auditoría</h2>
        {!quote.messageLogs?.length ? (
          <p className="mt-2 text-sm text-slate-600">Aún no hay mensajes registrados.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {quote.messageLogs.map((log) => (
              <li key={log.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <p className="font-semibold text-slate-900">
                  {log.channel} · {log.type} · {log.status}
                </p>
                <p>{log.recipient}</p>
                {log.subject && <p>{log.subject}</p>}
                <p className="text-slate-500">
                  {new Date(log.sentAt || log.createdAt).toLocaleString("es-ES")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
