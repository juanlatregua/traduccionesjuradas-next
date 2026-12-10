import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/azure-mail";
import { renderSimpleEmailHtml } from "@/lib/quote-messages";
import { sendStaffAlertSMS } from "@/lib/sms";
import { replyLink, type ReplyEvidence } from "@/lib/respuesta-guard";

export const REPLIED_MARK = "[AVISO STAFF] cliente contestó";

const LIVE_STATUSES = new Set(["SENT", "OPENED", "ACCEPTED"]);

// Aviso a Juan por dos canales (email + SMS) una sola vez por contacto; el rastro es un MessageLog.
export async function notifyClientReplied(
  quote: { id: string; quoteNumber: string; customerEmail: string; customerName: string | null },
  lastContact: Date,
  baseUrl: string,
  action: string,
  evidence?: ReplyEvidence,
) {
  try {
    const dup = await prisma.messageLog.findFirst({ where: { quoteId: quote.id, subject: REPLIED_MARK, createdAt: { gte: lastContact } }, select: { id: true } });
    if (dup) return;
    const { url, quoteUrl, isMessage } = replyLink({ baseUrl, quoteId: quote.id, evidence });
    const what = action === "close" ? "no se ha cerrado" : action === "inbox" ? "contéstale hoy" : "no se le ha recordado";
    const text = `El cliente contestó después del último contacto del presupuesto ${quote.quoteNumber} (${quote.customerName || quote.customerEmail}): ${what}. Revisa su respuesta en el buzón: ${url}`;
    const emailText = isMessage ? `${text}\n\nPresupuesto: ${quoteUrl}` : text;
    await prisma.messageLog.create({ data: { quoteId: quote.id, channel: "EMAIL", type: "INBOX_REPLY", recipient: "staff", subject: REPLIED_MARK, body: text, status: "NOTICE" } });
    await sendMail({
      to: process.env.ADMIN_EMAIL || "hola@traduccionesjuradas.net",
      subject: `El cliente contestó: revisa ${quote.quoteNumber}`,
      text: emailText,
      html: renderSimpleEmailHtml(emailText),
    }).catch((err) => console.error("[respuesta-aviso] aviso email fallo", err));
    await sendStaffAlertSMS(`Cliente contesto (${quote.quoteNumber}): ${what}. Revisa: ${url}`, `cliente_contesto ${quote.quoteNumber}`).catch(() => {});
  } catch (err) {
    console.error("[respuesta-aviso] aviso respuesta falló", quote.quoteNumber, err);
  }
}

// Bouchra 2026-00464 (10-dic-2026): contestó 1 min después del envío y el aviso esperó 35 h al cron de
// recordatorios (solo mira presupuestos de más de 24 h). Al entrar el email en la bandeja se avisa ya.
export async function avisarRespuestaAlEntrar(quoteId: string, inboxEmailId: string, receivedAt: Date) {
  try {
    const q = await prisma.quote.findUnique({
      where: { id: quoteId },
      select: { id: true, quoteNumber: true, customerEmail: true, customerName: true, status: true, sentAt: true, paidAt: true, deletedAt: true },
    });
    if (!q || q.deletedAt || q.paidAt || !q.sentAt || !LIVE_STATUSES.has(q.status) || receivedAt < q.sentAt) return;
    const lastReminder = await prisma.messageLog.findFirst({
      where: { quoteId, type: "REMINDER", status: "SENT" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    const lastContact = lastReminder && lastReminder.createdAt > q.sentAt ? lastReminder.createdAt : q.sentAt;
    if (receivedAt < lastContact) return;
    const baseUrl = (process.env.NEXTAUTH_URL || "https://www.traduccionesjuradas.net").replace(/\/$/, "");
    await notifyClientReplied(q, lastContact, baseUrl, "inbox", { inboxEmailId });
  } catch (err) {
    console.error("[respuesta-aviso] aviso al entrar falló", quoteId, err);
  }
}
