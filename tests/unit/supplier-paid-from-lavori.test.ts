import test from "node:test";
import assert from "node:assert/strict";
import { buildSupplierPaidEvent } from "../../lib/supplier-paid-payload.ts";

const base = { pagadoEn: new Date("2026-08-10T14:46:07Z"), encargoId: "enc1", source: "lavori.pago_marcado" as const };

test("sin evento previo crea payload PAID con valores por defecto", () => {
  const d = buildSupplierPaidEvent(null, { ...base, supplierName: "Morton", totalCents: 1000 });
  assert.equal(d.changed, true);
  if (!d.changed) return;
  assert.equal(d.payload.status, "PAID");
  assert.equal(d.payload.billingMode, "PER_ORDER");
  assert.equal(d.payload.supplierType, "UNKNOWN");
  assert.equal(d.payload.supplierName, "Morton");
  assert.equal(d.payload.totalCents, 1000);
  assert.equal(d.payload.paidAt, "2026-08-10T14:46:07.000Z");
  assert.match(d.message, /2026-08-10/);
});

test("ya PAID no cambia (idempotente)", () => {
  assert.deepEqual(buildSupplierPaidEvent({ status: "PAID" }, base), { changed: false });
});

test("conserva datos previos y no pisa proveedor ni total", () => {
  const d = buildSupplierPaidEvent(
    { status: "BOOKED", supplierType: "AUTONOMO", supplierName: "Ana", totalCents: 5000, invoiceNumber: "F1" },
    { ...base, supplierName: "Otra", totalCents: 1 }
  );
  assert.equal(d.changed, true);
  if (!d.changed) return;
  assert.equal(d.payload.supplierType, "AUTONOMO");
  assert.equal(d.payload.supplierName, "Ana");
  assert.equal(d.payload.totalCents, 5000);
  assert.equal(d.payload.invoiceNumber, "F1");
});

test("incluye el justificante cuando llega", () => {
  const d = buildSupplierPaidEvent(null, { ...base, proof: { url: "https://x/y.pdf", pathname: "p", name: "y.pdf" } });
  assert.equal(d.changed, true);
  if (!d.changed) return;
  assert.equal(d.payload.proofUrl, "https://x/y.pdf");
  assert.equal(d.payload.proofName, "y.pdf");
});
