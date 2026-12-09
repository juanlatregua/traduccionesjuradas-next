// Petición de reseña personal a clientes entregados hace 3-21 días SIN incidencias.
//   npx tsx --env-file=.env.local scripts/resenas-semanal.ts            → solo lista (no envía)
//   npx tsx --env-file=.env.local scripts/resenas-semanal.ts --enviar   → email + SMS y deja evento en el pedido
// Excluye: ya pedida a ese email, corrección/devolución/queja en eventos, email del cliente tras la entrega con
// palabras de problema, papel sin enviar, clientes con facturación mensual (empresa), WhatsApp sin email y la lista
// manual /Users/Shared/marketing-tjnet/no-resena.txt (un email por línea: ya reseñaron o no conviene).
import { existsSync, readFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { sendMail, getGraphAccessToken, getMailboxAddress } from "@/lib/azure-mail";
import { renderClientMessageHtml } from "@/lib/email";
import { sendClientNotification, formatPhoneSpain } from "@/lib/sms";

const URL = (process.env.NEXT_PUBLIC_GOOGLE_REVIEWS_URL_TJ || "").startsWith("https://g.page")
  ? process.env.NEXT_PUBLIC_GOOGLE_REVIEWS_URL_TJ!
  : "https://g.page/r/CXNkD-6dU8sZEBM/review";
const LISTA = "/Users/Shared/marketing-tjnet/no-resena.txt";
const MALO_EVENTO = /correc|refund|reembols|devol|dispute|cancel|complaint|queja|reopen/i;
const MALO_EMAIL = /error|errat|corregir|correcci|falta|problema|queja|reclam|equivoc|no he recibido|todav[ií]a no|incorrect|mal escrit|retraso/i;
const DIA = 86400000;

function nombre(raw: string | null): string {
  const n = (raw || "").trim();
  if (!n || /[@\d_]/.test(n) || !/\s/.test(n) && n === n.toLowerCase()) return "";
  const first = n.split(/\s+/)[0];
  return first === first.toUpperCase() ? first[0] + first.slice(1).toLowerCase() : first;
}

async function main() {
  const enviar = process.argv.includes("--enviar");
  const p: any = prisma;
  const manual = new Set(existsSync(LISTA) ? readFileSync(LISTA, "utf8").split(/\s+/).map((s) => s.trim().toLowerCase()).filter(Boolean) : []);
  const pedidas = new Set(
    (await p.orderEvent.findMany({ where: { type: "notification.review_request.sent" }, select: { payload: true, order: { select: { clientEmail: true } } } }))
      .map((e: any) => String(e.payload?.toEmail || e.order?.clientEmail || "").toLowerCase()),
  );
  const mensuales = new Set(
    (await p.customer.findMany({ where: { billingCycle: "MONTHLY" }, select: { email: true } })).map((c: any) => String(c.email || "").toLowerCase()),
  );
  const desde = new Date(Date.now() - 21 * DIA), hasta = new Date(Date.now() - 3 * DIA);
  const orders = await p.order.findMany({
    where: { paymentStatus: "PAID", deliveryState: "TRADUCIDO", paidAt: { gte: new Date(Date.now() - 60 * DIA) } },
    select: { id: true, reference: true, clientName: true, clientEmail: true, clientPhone: true, clientLocale: true, langPair: true, deliveryType: true, shippedAt: true, events: { select: { type: true, createdAt: true } } },
  });
  const t = await getGraphAccessToken();
  const vistos = new Set<string>();
  const sale: string[] = [], fuera: string[] = [];
  let enviados = 0;
  for (const o of orders) {
    const em = String(o.clientEmail || "").toLowerCase();
    const entrega = o.events.filter((e: any) => e.type === "notification.delivery_ready.sent").map((e: any) => e.createdAt).sort()[0];
    if (!entrega || entrega < desde || entrega > hasta) continue;
    const motivo =
      !em || em.endsWith("whatsapp.local") ? "sin email" :
      vistos.has(em) ? "email repetido" :
      pedidas.has(em) ? "ya pedida" :
      manual.has(em) ? "lista no-resena" :
      mensuales.has(em) ? "empresa (mensual)" :
      o.events.some((e: any) => MALO_EVENTO.test(e.type)) ? "incidencia en el pedido" :
      o.deliveryType === "PAPER_SHIP" && !o.shippedAt ? "papel sin enviar" : "";
    vistos.add(em);
    if (motivo) { fuera.push(`${o.reference} ${em} — ${motivo}`); continue; }
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${getMailboxAddress()}/messages?$search="${em}"&$top=25&$select=from,receivedDateTime,uniqueBody`, { headers: { Authorization: `Bearer ${t}`, Prefer: 'outlook.body-content-type="text"' } });
    const msgs = ((await r.json()) as any).value || [];
    const queja = msgs.find((m: any) => m.from?.emailAddress?.address?.toLowerCase() === em && new Date(m.receivedDateTime) >= entrega && MALO_EMAIL.test(m.uniqueBody?.content || ""));
    if (queja) { fuera.push(`${o.reference} ${em} — su email del ${queja.receivedDateTime.slice(0, 10)} suena a problema`); continue; }

    const nm = nombre(o.clientName), fr = String(o.langPair || "").includes("fr"), lfr = o.clientLocale === "fr";
    const firma = fr ? "Juan Silva Moreno\nTraductor jurado de francés · MAEC n.º 3850" : "El equipo de traduccionesjuradas.net";
    const subject = lfr ? "Votre avis sur notre traduction assermentée" : "¿Nos ayuda con una reseña en Google?";
    const body = lfr
      ? `Bonjour${nm ? " " + nm : ""},\n\nIl y a quelques jours, nous vous avons livré votre traduction assermentée. Nous espérons qu'elle vous a été utile pour votre démarche.\n\nSi vous êtes satisfait, un avis sur Google nous aide énormément à ce que d'autres personnes nous trouvent. Cela prend une minute :\n${URL}\n\nMerci beaucoup,\nJuan Silva Moreno\nTraducteur-juré de français · MAEC n° 3850`
      : `Hola${nm ? ", " + nm : ""}:\n\nHace unos días le entregamos su traducción jurada. Esperamos que le haya servido para su trámite.\n\nSi quedó contento con el servicio, una reseña en Google nos ayuda muchísimo a que otras personas nos encuentren. Es un minuto:\n${URL}\n\nMuchas gracias,\n${firma}`;
    const sms = lfr
      ? `Bonjour${nm ? " " + nm : ""}, merci pour votre confiance. Si notre traduction vous a été utile, votre avis Google nous aide beaucoup : ${URL}`
      : `Hola${nm ? " " + nm : ""}, gracias por confiar en traduccionesjuradas.net. Si le sirvió su traducción jurada, una reseña en Google nos ayuda mucho: ${URL}`;
    sale.push(`${o.reference} ${em}${o.clientPhone ? " +SMS" : ""} (${lfr ? "FR" : "ES"}, ${fr ? "Juan" : "equipo"})`);
    if (!enviar) continue;
    await sendMail({ to: em, subject, html: renderClientMessageHtml(body), saveToSentItems: true });
    await p.orderEvent.create({ data: { orderId: o.id, type: "notification.review_request.sent", message: "Petición de reseña personal (agente de marketing).", payload: { channel: "EMAIL", toEmail: em, reviewUrl: URL, actorEmail: "agente-marketing" } } });
    if (o.clientPhone) await sendClientNotification({ to: formatPhoneSpain(o.clientPhone), body: sms }).catch(() => null);
    enviados++;
    await new Promise((res) => setTimeout(res, 800));
  }
  console.log(`${enviar ? "ENVIADAS" : "SALDRÍAN"} (${sale.length}):\n  ${sale.join("\n  ") || "-"}\nFUERA (${fuera.length}):\n  ${fuera.join("\n  ") || "-"}`);
  if (enviar) console.log(`emails enviados: ${enviados}`);
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
