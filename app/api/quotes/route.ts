import { PAGE_TARIFF_MARK } from "@/lib/pricing-engine/page-pricing";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAccess } from "@/lib/staff-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  calculateValidUntil,
  computeQuoteTotals,
  generateQuoteNumber,
  generateQuoteToken,
} from "@/lib/quotes";
import { parseCreateQuoteInput } from "@/lib/quote-validators";
import { serializeQuote } from "@/lib/quote-serializer";
import { LEAD_PAIRABLE_STATUSES } from "@/lib/lavori-lead-match";
import { inheritBillingFromHistory } from "@/lib/recurrent-client-db";
import { casoIdEnSombra, tomarVigente } from "@/lib/caso/sombra";
import { anclasDeExpediente, paresDe } from "@/lib/caso/sombra-plan";
import { esBorradorSustituible } from "@/lib/caso/hilo";
import { casoDeLaPeticion, presupuestoVivoDelCaso } from "@/lib/caso/hilo-db";
import { aliasDesdeEnv } from "@/lib/caso/identidad";
import { anclaDelCaso } from "@/lib/lectura-constructor/caso";

export const runtime = "nodejs";

async function generateUniqueQuoteNumber() {
  const year = new Date().getFullYear();
  const prefix = `${year}-`;
  const baseCount = await prisma.quote.count({
    where: {
      quoteNumber: {
        startsWith: prefix,
      },
    },
  });
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = await generateQuoteNumber(baseCount + attempt + 1, new Date());
    const exists = await prisma.quote.findUnique({
      where: { quoteNumber: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  throw new Error("No se pudo generar número de presupuesto único.");
}

async function generateUniquePublicToken() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const token = generateQuoteToken(28);
    const exists = await prisma.quote.findUnique({
      where: { publicToken: token },
      select: { id: true },
    });
    if (!exists) return token;
  }
  throw new Error("No se pudo generar token público único.");
}

export async function POST(req: Request) {
  const access = await requireStaffAccess(req);
  if (!access.ok) {
    return NextResponse.json({ ok: false, error: access.error }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = await checkRateLimit({
    key: `quotes:create:${access.email}:${ip}`,
    limit: 60,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "Demasiadas operaciones de alta. Inténtalo en unos minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const expedienteRef =
      typeof body.expedienteRef === "string" && body.expedienteRef.trim()
        ? body.expedienteRef.trim().slice(0, 40)
        : null;
    const lavoriLeadRef =
      typeof body.lavoriLeadRef === "string" && body.lavoriLeadRef.trim()
        ? body.lavoriLeadRef.trim().slice(0, 40)
        : null;
    const parsed = parseCreateQuoteInput(body);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    // Alta desde la ficha del caso: el caso ancla solo si el cliente del presupuesto es el del caso.
    const casoPedido = typeof body.casoId === "string" && /^[A-Za-z0-9_-]{6,40}$/.test(body.casoId.trim()) ? body.casoId.trim() : null;
    const casoFicha = casoPedido ? await prisma.caso.findUnique({ where: { id: casoPedido }, select: { id: true, email: true, phone9: true } }).catch(() => null) : null;
    const casoAncla =
      casoFicha &&
      anclaDelCaso({ email: parsed.data.customerEmail, phone: parsed.data.customerPhone }, casoFicha, {
        alias: aliasDesdeEnv(),
        propios: [process.env.EMAIL_FROM, process.env.ADMIN_EMAIL],
      })
        ? casoFicha.id
        : null;

    const issuedAt = new Date();
    const validUntil = calculateValidUntil(issuedAt, parsed.data.validityDays);
    const totals = computeQuoteTotals({
      lines: parsed.data.lines,
      discountType: parsed.data.discountType,
      discountValue: parsed.data.discountValue,
      vatRate: parsed.data.vatRate,
      deliveryType: parsed.data.deliveryType,
      shippingBase:
        parsed.data.deliveryType === "PAPER_SHIP"
          ? parsed.data.shippingBase
          : 0,
    });

    const [quoteNumber, publicToken] = await Promise.all([
      generateUniqueQuoteNumber(),
      generateUniquePublicToken(),
    ]);

    const urlsCaso = totals.lines.map((l) => l.sourceFileUrl).filter((u): u is string => Boolean(u));
    const [hashesCaso, clienteCaso] = await Promise.all([
      urlsCaso.length
        ? prisma.documentAnalysis.findMany({ where: { fileUrl: { in: urlsCaso }, fileHash: { not: null } }, select: { fileHash: true } }).catch(() => [])
        : Promise.resolve([]),
      prisma.customer
        .findFirst({ where: { email: { equals: parsed.data.customerEmail.trim(), mode: "insensitive" } }, select: { id: true } })
        .catch(() => null),
    ]);
    const parCaso = paresDe(parsed.data.sourceLang, parsed.data.targetLang)[0] ?? null;
    const senalCaso = {
      entrada: "constructor",
      contacto: { email: parsed.data.customerEmail, phone: parsed.data.customerPhone, nombre: parsed.data.customerName },
      pares: parCaso ? [parCaso] : [],
      docs: { hashes: [...new Set(hashesCaso.map((h) => h.fileHash!))], contentKeys: [] },
      anclas: { ...anclasDeExpediente(expedienteRef), lprRef: lavoriLeadRef, casoId: casoAncla },
      customerId: clienteCaso?.id ?? null,
      actor: access.email || "staff",
    };

    // Un presupuesto vivo por caso y par (F3b): cambiarlo es editar el mismo, no montar
    // otro número. Se mira antes de escribir el caso (dry-run) y otra vez bajo candado.
    type Vivo = Awaited<ReturnType<typeof presupuestoVivoDelCaso>>;
    const bloqueante = (vivo: Vivo) =>
      vivo &&
      !esBorradorSustituible(
        { ...vivo, envios: vivo._count.messageLogs, pedidos: vivo._count.orders },
        { customerEmail: parsed.data.customerEmail, sourceLang: parsed.data.sourceLang, targetLang: parsed.data.targetLang, expedienteRef },
        new Date()
      )
        ? vivo
        : null;
    const ocupado = (vivo: NonNullable<Vivo>) =>
      NextResponse.json(
        {
          ok: false,
          existingQuoteId: vivo.id,
          error: `Este caso ya tiene el presupuesto ${vivo.quoteNumber} para ${parCaso}: cámbialo con «Editar datos y líneas» en vez de montar otro.`,
        },
        { status: 409 }
      );
    const previo = await casoDeLaPeticion(senalCaso);
    const yaVivo = bloqueante(await presupuestoVivoDelCaso(previo.casoId, parCaso).catch(() => null));
    if (yaVivo) return ocupado(yaVivo);

    // Caso en sombra (F2): en su propia transacción y ANTES de la del alta; un fallo = sin caso.
    const casoId = await casoIdEnSombra(senalCaso);

    const createdTx = await prisma.$transaction(async (tx) => {
      if (casoId && parCaso) {
        const [candado] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('hilo'), hashtext(${`${casoId}|${parCaso}`})) AS ok`;
        if (!candado?.ok) return { quote: null, huerfano: null, carrera: null, ocupadoAhora: true };
        const carrera = bloqueante(await presupuestoVivoDelCaso(casoId, parCaso, tx));
        if (carrera) return { quote: null, huerfano: null, carrera, ocupadoAhora: false };
      }
      // Cliente que vuelve con el email en otra capitalización: se enlaza a SU ficha
      // (con sus datos de facturación) en vez de crear una ficha gemela vacía.
      const existente = await tx.customer.findFirst({
        where: { email: { equals: parsed.data.customerEmail.trim(), mode: "insensitive" } },
        select: { email: true },
      });
      const customer = await tx.customer.upsert({
        where: { email: existente?.email ?? parsed.data.customerEmail },
        update: {
          name: parsed.data.customerName,
          phone: parsed.data.customerPhone || undefined,
        },
        create: {
          name: parsed.data.customerName,
          email: parsed.data.customerEmail,
          phone: parsed.data.customerPhone,
        },
      });

      // Borrador HUÉRFANO del intento anterior: mismo cliente y par, DRAFT de hace
      // ≤2 h que nunca se envió ni se formalizó (00121/00122, 00146/00147, 00151/00152:
      // se montaba, se volvía atrás y se creaba otro). Se retira para que quede UN
      // presupuesto por intento; su solicitud lavori pasa al nuevo más abajo.
      const huerfano = await tx.quote.findFirst({
        where: {
          status: "DRAFT",
          deletedAt: null,
          customerEmail: parsed.data.customerEmail,
          sourceLang: parsed.data.sourceLang,
          targetLang: parsed.data.targetLang,
          createdAt: { gte: new Date(Date.now() - 2 * 3_600_000) },
          // Otro expediente = otro encargo: un intermediario manda dos clientes con
          // el mismo email y par (Nuria, 00227/00228, 6-oct-2026).
          expedienteRef: expedienteRef ?? null,
          messageLogs: { none: {} },
          orders: { none: {} },
        },
        select: { id: true, quoteNumber: true },
        orderBy: { createdAt: "desc" },
      });
      if (huerfano) await tx.quote.update({ where: { id: huerfano.id }, data: { deletedAt: new Date(), liveCasoKey: null } });

      const quote = await tx.quote.create({
        data: {
          quoteNumber,
          status: "DRAFT",
          customerId: customer.id,
          customerName: parsed.data.customerName,
          customerEmail: parsed.data.customerEmail,
          customerPhone: parsed.data.customerPhone,
          sourceLang: parsed.data.sourceLang,
          targetLang: parsed.data.targetLang,
          deliveryType: parsed.data.deliveryType,
          shippingBase:
            parsed.data.deliveryType === "PAPER_SHIP"
              ? parsed.data.shippingBase
              : 0,
          vatRate: totals.vatRate,
          discountType: parsed.data.discountType,
          discountValue: parsed.data.discountValue,
          notesLegal: parsed.data.notesLegal,
          deliveryTerm: parsed.data.deliveryTerm,
          holderNames: parsed.data.holderNames,
          validityDays: parsed.data.validityDays,
          issuedAt,
          validUntil,
          publicToken,
          subtotal: totals.subtotal,
          discountAmount: totals.discountAmount,
          shippingAmount: totals.shippingAmount,
          vatAmount: totals.vatAmount,
          total: totals.total,
          adminCreatedBy: access.email,
          expedienteRef,
          casoId,
          // Marca de la tarifa por página DE→ES (el builder solo la manda si todas
          // las filas siguen tal cual las dejó el motor). Cualquier otro valor se ignora.
          ...(body.autoPricedBy === PAGE_TARIFF_MARK ? { autoPricedBy: PAGE_TARIFF_MARK } : {}),
          marginPct: parsed.data.marginPct,
          paymentMethods: parsed.data.paymentMethods,
          contactWhatsapp: parsed.data.contactWhatsapp,
          pdfLang: parsed.data.pdfLang,
          lines: {
            create: totals.lines.map((line) => ({
              description: line.description,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              supplierUnitCost: line.supplierUnitCost,
              lineTotal: line.lineTotal,
              sourceFileUrl: line.sourceFileUrl,
              pageStart: line.pageStart,
              pageEnd: line.pageEnd,
              docKind: line.docKind,
            })),
          },
        },
        include: {
          customer: true,
          lines: true,
        },
      });

      return { quote, huerfano, carrera: null, ocupadoAhora: false };
    });
    if (createdTx.ocupadoAhora) {
      return NextResponse.json({ ok: false, error: "Se está creando otro presupuesto de este caso y par ahora mismo: espera unos segundos y vuelve a intentarlo." }, { status: 409 });
    }
    if (!createdTx.quote) return ocupado(createdTx.carrera!);
    const created = createdTx.quote;
    await tomarVigente(created.id, casoId, "constructor");
    await inheritBillingFromHistory(created.customerId, parsed.data.customerEmail).catch((err) =>
      console.error("[quotes:create] herencia de facturación falló:", err)
    );
    if (createdTx.huerfano) {
      console.log(`[quotes:create] borrador huérfano ${createdTx.huerfano.quoteNumber} retirado por ${created.quoteNumber}`);
      await prisma.lavoriPriceRequest
        .updateMany({ where: { quoteId: createdTx.huerfano.id }, data: { quoteId: created.id } })
        .catch((err) => console.error("[quotes:create] retie lavori failed", err));
    }

    // Vínculo presupuesto↔solicitud de precio lavori (Fase 2): si el presupuesto
    // nace del expediente de un lead con solicitud en lavori, se ata aquí para que
    // el pago dispare precio_aceptado sobre el encargo existente. No bloqueante.
    // De la misma solicitud sale la identidad del jurado (directriz 12-ago:
    // nombre + nº MAEC en la cotización) — el nº desde el Collaborator mapeado.
    // Tambien por lavoriLeadRef (lead SIN expediente, p. ej. WhatsApp: el builder
    // abierto con ?lead= manda la ref) — sin esto el pago no encontraba la solicitud
    // y el traductor no se enteraba de que el cliente habia aceptado su precio.
    // Francés = Juan (17-sep-2026): el presupuesto no se ata a la cifra ni al nombre
    // de un jurado de lavori (2026-00160 salió atado a los 1.330 € de Patricia).
    // Por expediente solo se ata la solicitud del MISMO par, y además se reconoce por
    // la huella de los documentos la que Juan pidió desde el constructor sin
    // expediente (26_C3617B, 2-oct-2026: el presupuesto IT>ES quedó atado a una EN>ES
    // de la puerta y la de Miguel, con su precio, suelta).
    const { isCasaPair } = await import("@/lib/lavori-bridge");
    const { contentKeyForQuote, freshLeadsByContentKey, parFromLangs } = await import("@/lib/lavori-dup-guard");
    const esCasa = isCasaPair(`${parsed.data.sourceLang}->${parsed.data.targetLang}`);
    const par = parFromLangs(parsed.data.sourceLang, parsed.data.targetLang);
    const contentKey = par && !esCasa ? await contentKeyForQuote(created.id, par).catch(() => null) : null;
    const porHuella = contentKey
      ? (await freshLeadsByContentKey(contentKey, ["SENT", "PRICED"]).catch(() => [])).map((l) => l.id)
      : [];
    if ((expedienteRef || lavoriLeadRef || porHuella.length > 0) && !esCasa) {
      try {
        await prisma.lavoriPriceRequest.updateMany({
          where: {
            quoteId: null,
            OR: [
              ...(lavoriLeadRef ? [{ ref: lavoriLeadRef }] : []),
              ...(expedienteRef ? [{ expedienteRef, ...(par ? { par } : {}) }] : []),
              ...(porHuella.length > 0 ? [{ id: { in: porHuella } }] : []),
            ],
          },
          data: { quoteId: created.id },
        });
        const lpr = await prisma.lavoriPriceRequest.findFirst({
          where: { quoteId: created.id, status: { in: [...LEAD_PAIRABLE_STATUSES] } },
          orderBy: { updatedAt: "desc" },
          select: { miembroId: true, miembroNombre: true },
        });
        if (lpr?.miembroNombre) {
          const { LAVORI_MEMBER_COLLABORATOR_EMAIL } = await import("@/lib/lavori-bridge");
          const email = lpr.miembroId ? LAVORI_MEMBER_COLLABORATOR_EMAIL[lpr.miembroId] : undefined;
          const collaborator = email
            ? await prisma.collaborator.findUnique({
                where: { email },
                select: { fullName: true, swornNumber: true },
              })
            : null;
          await prisma.quote.update({
            where: { id: created.id },
            data: {
              translatorName: collaborator?.fullName || lpr.miembroNombre,
              translatorMaec: collaborator?.swornNumber || null,
            },
          });
        }
      } catch (err) {
        console.error("[quotes:create] lavori link failed", err);
      }
    }

    return NextResponse.json({ ok: true, quote: serializeQuote(created) });
  } catch (err: any) {
    console.error("[quotes:create] error", err);
    if (err?.code === "P2028" || err?.code === "P2024") {
      return NextResponse.json({ ok: false, error: "La base de datos está ocupada: vuelve a intentarlo en unos segundos." }, { status: 409 });
    }
    return NextResponse.json(
      { ok: false, error: err?.message || "No se pudo crear el presupuesto." },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  const access = await requireStaffAccess(req);
  if (!access.ok) {
    return NextResponse.json({ ok: false, error: access.error }, { status: 403 });
  }

  const url = new URL(req.url);
  const status = String(url.searchParams.get("status") || "").toUpperCase();
  const allowedStatuses = [
    "DRAFT",
    "SENT",
    "OPENED",
    "ACCEPTED",
    "PAID",
    "IN_PROGRESS",
    "DELIVERED",
    "EXPIRED",
  ] as const;
  const where =
    status && status !== "ALL" && allowedStatuses.includes(status as any)
      ? ({
          status: status as (typeof allowedStatuses)[number],
        } as const)
      : undefined;

  const rows = await prisma.quote.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 120,
    include: {
      lines: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "desc" }, take: 5 },
      messageLogs: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });

  return NextResponse.json({
    ok: true,
    quotes: rows.map((row) => serializeQuote(row)),
  });
}
