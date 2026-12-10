export type SupplierPaidSource = "lavori.pago_marcado" | "backfill.lavori";

export type SupplierPaidProof = { url: string; pathname?: string | null; name?: string | null };

export type SupplierPaidInput = {
  pagadoEn: Date;
  encargoId: string;
  supplierName?: string | null;
  totalCents?: number | null;
  proof?: SupplierPaidProof | null;
  source: SupplierPaidSource;
};

export type SupplierPaidDecision =
  | { changed: false }
  | { changed: true; payload: Record<string, unknown>; message: string };

export function buildSupplierPaidEvent(
  prev: Record<string, unknown> | null | undefined,
  input: SupplierPaidInput
): SupplierPaidDecision {
  const prevStatus = String(prev?.status || "").toUpperCase();
  if (prevStatus === "PAID") return { changed: false };

  const base = prev || {};
  const payload: Record<string, unknown> = {
    billingMode: "PER_ORDER",
    supplierType: "UNKNOWN",
    ...base,
    status: "PAID",
    paidAt: input.pagadoEn.toISOString(),
    encargoId: input.encargoId,
    source: input.source,
  };
  if (!payload.supplierName && input.supplierName) payload.supplierName = input.supplierName;
  if ((payload.totalCents == null || payload.totalCents === "") && input.totalCents != null) {
    payload.totalCents = input.totalCents;
  }
  if (input.proof?.url) {
    payload.proofUrl = input.proof.url;
    if (input.proof.pathname) payload.proofKey = input.proof.pathname;
    if (input.proof.name) payload.proofName = input.proof.name;
  }
  return {
    changed: true,
    payload,
    message: `Pago al traductor marcado en lavori el ${input.pagadoEn.toISOString().slice(0, 10)}: proveedor PAGADO.`,
  };
}
