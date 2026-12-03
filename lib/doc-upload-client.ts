"use client";

// Subida directa del navegador a Blob por /api/documents/upload. El modo
// (público/privado) lo decide el servidor, que rechaza el flujo que no toca
// (lib/doc-upload-flow.ts): un modo viejo en caché falla, nunca sube en público.

import type { PutBlobResult } from "@vercel/blob";

type UploadOpts = {
  clientPayload?: string;
  multipart?: boolean;
  onUploadProgress?: (e: { loaded: number; total: number; percentage: number }) => void;
};

let access: Promise<"public" | "private"> | null = null;

function uploadAccess(): Promise<"public" | "private"> {
  access ??= fetch("/api/documents/upload", { cache: "no-store" })
    .then((r) => r.json())
    .then((j) => (j?.access === "private" ? "private" : "public") as "public" | "private")
    .catch(() => {
      access = null;
      return "public" as const;
    });
  return access;
}

export async function uploadDoc(pathname: string, file: File, opts: UploadOpts = {}): Promise<PutBlobResult> {
  const [{ upload, uploadPresigned }, mode] = await Promise.all([import("@vercel/blob/client"), uploadAccess()]);
  // Privado: URL prefirmada (la tienda privada va por OIDC, sin token rw que firme un token de cliente).
  const put = mode === "private" ? uploadPresigned : upload;
  return put(pathname, file, { ...opts, access: mode, handleUploadUrl: "/api/documents/upload" });
}
