"use client";

// Subida directa del navegador a Blob por /api/documents/upload. El modo
// (público/privado) lo decide el servidor: si el navegador pidiera otro, el token
// de la tienda no casaría y la subida fallaría en vez de quedar pública.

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
  const [{ upload }, mode] = await Promise.all([import("@vercel/blob/client"), uploadAccess()]);
  return upload(pathname, file, { ...opts, access: mode, handleUploadUrl: "/api/documents/upload" });
}
