import { test } from "node:test";
import assert from "node:assert/strict";
import { fitAttachmentsInEmail, linksForMissing } from "../../lib/attachment-fit.ts";

const a = (n: number) => ({ contentBytes: "x".repeat(n) });

test("fitAttachmentsInEmail: lo que no cabe sale como null, en orden y contando la factura", () => {
  const out = fitAttachmentsInEmail([a(4), null, a(4), a(3), a(1)], [a(2)], 10);
  assert.deepEqual(out.map((x) => (x ? x.contentBytes.length : null)), [4, null, 4, null, null]);
});

test("fitAttachmentsInEmail: todo cabe sin factura", () => {
  const out = fitAttachmentsInEmail([a(3), a(3)], [], 10);
  assert.equal(out.filter(Boolean).length, 2);
});

test("linksForMissing: solo los que no van adjuntos, con su enlace", () => {
  const files = [{ url: "https://b/1.pdf", filename: "Uno.pdf" }, { url: "https://b/2.pdf", filename: null }];
  assert.equal(linksForMissing(files, [{}, null]), "\n\nDocumentos para descargar:\nDocumento 2\nhttps://b/2.pdf");
  assert.equal(linksForMissing(files, [{}, {}]), "");
});
