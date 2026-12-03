import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getOrderDetail, saveShippingData, saveBillingData } from "@/lib/orders";
import { getWorkflowState } from "@/lib/workflow";
import { sendInvoiceAfterClientBilling } from "@/lib/delivery-invoice";
import { generateOrderToken } from "@/lib/order-token";

export const runtime = "nodejs";

type Params = { params: { reference: string } };

/* GET  /api/orders/:reference  — order detail for authenticated client */
export async function GET(_req: Request, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ ok: false, error: "Sesion requerida." }, { status: 401 });
  }

  try {
    const order = await getOrderDetail(params.reference, session.user.email);
    if (!order) {
      return NextResponse.json({ ok: false, error: "Pedido no encontrado." }, { status: 404 });
    }
    const workflowState = getWorkflowState(order);
    // Los eventos son internos (coste, margen, traductor): al cliente solo sus documentos.
    const events = order.events.filter((e) => e.type === "order.source_document_uploaded");
    // Con sesión no hay ?token en la URL: el de pedido abre sus documentos privados en /api/files.
    let fileToken = "";
    try {
      fileToken = generateOrderToken(order.reference, { ttlSeconds: 86400 });
    } catch {}
    return NextResponse.json({ ok: true, order: { ...order, events, workflowState }, fileToken });
  } catch (err) {
    console.error("[orders] error fetching order", err);
    return NextResponse.json({ ok: false, error: "Error al consultar pedido." }, { status: 500 });
  }
}

/* PATCH /api/orders/:reference  — update shipping or billing data */
type PatchBody = {
  shipping?: {
    name: string;
    phone: string;
    address: string;
    city: string;
    province: string;
    postalCode: string;
    country?: string;
  };
  billing?: {
    fiscalName: string;
    nif: string;
    address: string;
    city: string;
    postalCode: string;
    country?: string;
    email: string;
  };
};

export async function PATCH(req: Request, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ ok: false, error: "Sesion requerida." }, { status: 401 });
  }

  try {
    const order = await getOrderDetail(params.reference, session.user.email);
    if (!order) {
      return NextResponse.json({ ok: false, error: "Pedido no encontrado." }, { status: 404 });
    }

    const body = (await req.json()) as PatchBody;

    if (body.shipping) {
      await saveShippingData(order.id, body.shipping);
    }

    if (body.billing) {
      await saveBillingData(order.id, {
        ...body.billing,
        requested: Boolean(order.billing?.requested),
      });
      await sendInvoiceAfterClientBilling(order.id, session.user.email).catch((e) => console.error("[orders] auto invoice failed", e));
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[orders] error updating order", err);
    return NextResponse.json({ ok: false, error: "Error al actualizar pedido." }, { status: 500 });
  }
}
