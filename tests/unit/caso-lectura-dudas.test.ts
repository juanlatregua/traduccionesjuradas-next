import test from "node:test";
import assert from "node:assert/strict";
import { destinoDeclarado } from "../../lib/caso/presupuestar.ts";
import { QUESTION_KINDS, READING_JSON_SCHEMA } from "../../lib/lectura/schema.ts";
import { READING_SYSTEM_PROMPT } from "../../lib/lectura/prompt.ts";

test("destino declarado: solo si todos los documentos dicen el mismo código", () => {
  assert.equal(destinoDeclarado([{ targetLanguage: "it" }, { targetLanguage: "IT" }]), "it");
  assert.equal(destinoDeclarado([{ targetLanguage: "it" }, { targetLanguage: "en" }]), null);
  assert.equal(destinoDeclarado([{ targetLanguage: "unknown" }]), null);
  assert.equal(destinoDeclarado([{ targetLanguage: null }]), null);
  assert.equal(destinoDeclarado([]), null);
});

test("documentos anunciados que no han llegado: tipo de duda propio, en el esquema y en el prompt", () => {
  assert.ok(QUESTION_KINDS.includes("missing_documents"));
  assert.ok(JSON.stringify(READING_JSON_SCHEMA).includes("missing_documents"));
  assert.match(READING_SYSTEM_PROMPT, /pregunta de tipo missing_documents/);
});
