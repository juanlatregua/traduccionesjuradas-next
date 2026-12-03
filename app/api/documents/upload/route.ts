// app/api/documents/upload/route.ts — Client-side upload handler
// Uses Vercel Blob client uploads to bypass 4.5MB serverless body limit

import { NextResponse } from "next/server";
import { handleUpload, handleUploadPresigned, type HandleUploadBody, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isBlobConfigured } from "@/lib/payment-config";
import { requireStaffAccess } from "@/lib/staff-auth";
import { prisma } from "@/lib/prisma";
import { completionBlobPrefix, completionBlockReason, completionQuota } from "@/lib/q-journey";
import { completionHistory } from "@/lib/quote-billing";
import { clientUploadAccess, issuePrivateUploadToken, PRESIGNED_UPLOAD_TTL_MS, type UploadRules } from "@/lib/blob-store";
import { uploadFlowError } from "@/lib/doc-upload-flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB: puerta (el documento pasa por el análisis IA)
// Página /expediente (clientPayload kind "expediente"): expedientes escaneados y ZIP,
// subida directa a Blob por partes; nadie los analiza al subir (Juan, 24-sep).
const EXPEDIENTE_MAX_FILE_SIZE = 500 * 1024 * 1024;
const ZIP_TYPES = ["application/zip", "application/x-zip-compressed"];

// Tope global de ficheros públicos al día (generoso: un expediente son hasta ~300).
const GLOBAL_DAILY_UPLOADS = 5000;

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/heic",
  "image/tiff",
  "image/webp",
];

// Staff (zona traductor) sube también ENTREGAS: traducciones en Word y ficheros
// grandes. Antes iban por /api/upload con el fichero dentro de la función, y
// Vercel corta el cuerpo en 4,5 MB con un «Request Entity Too Large» en texto
// plano → «Unexpected token 'R'» al guardar la entrega (Juan, 16-sep-2026).
const STAFF_MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const STAFF_EXTRA_TYPES = [
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/heif",
  "text/plain",
  ...ZIP_TYPES,
];

// El navegador pregunta el modo antes de subir: público (handleUpload) o, con
// BLOB_PRIVADO=on, privado por el flujo prefirmado (ver lib/blob-store.ts).
export async function GET() {
  return NextResponse.json({ access: clientUploadAccess() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const ip = getClientIp(req);

  // El staff (zona-traductor) sube expedientes enteros → exento del tope
  // público de subidas.
  const staff = await requireStaffAccess(req);
  if (!staff.ok) {
    // Rate limit: 400 subidas por IP por día (expedientes de hasta 300 documentos,
    // caso Tomás 23-sep; el gate RGPD sigue activo en onBeforeGenerateToken).
    const rl = await checkRateLimit({
      key: `doc-upload:${ip}`,
      limit: 400,
      windowMs: 24 * 60 * 60 * 1000,
    });
    if (!rl.ok) {
      return NextResponse.json(
        { ok: false, error: "Has superado el límite diario de subidas. Inténtalo mañana." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }
  }

  if (!isBlobConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Almacenamiento no configurado. Contacta con soporte." },
      { status: 503 }
    );
  }

  // Mismas reglas para los dos flujos: tipos, tamaño y carpeta del presupuesto.
  const rulesFor = async (pathname: string, clientPayload: string | null): Promise<UploadRules> => {
    const parsed = clientPayload ? JSON.parse(clientPayload) : {};
    // Tope global diario (una por fichero): las 400 por IP se esquivan rotando IP.
    if (!staff.ok) {
      const global = await checkRateLimit({
        key: "upload:global",
        limit: GLOBAL_DAILY_UPLOADS,
        windowMs: 24 * 60 * 60 * 1000,
      });
      if (!global.ok) {
        throw new Error("Hoy hemos alcanzado el límite de subidas. Escríbenos a hola@traduccionesjuradas.net y te ayudamos.");
      }
    }
    // «Falta algo» de /q: el cliente ya tiene presupuesto (no hay gate RGPD de
    // puerta); el enlace del presupuesto fija la carpeta, y solo caben tipos
    // de la puerta y 20 MB por fichero.
    if (!staff.ok && parsed.kind === "quote-completion") {
      const quote = await prisma.quote.findUnique({
        where: { publicToken: String(parsed.token || "") },
        select: { id: true, paidAt: true, status: true, validUntil: true, deletedAt: true },
      });
      if (!quote || completionBlockReason(quote) || !pathname.startsWith(completionBlobPrefix(quote.id))) {
        throw new Error("Enlace de presupuesto no válido.");
      }
      // Mismo tope que /complete, ya al pedir el token: no se suben ficheros que luego se rechazarían.
      if (completionQuota(await completionHistory(quote.id), 1)) {
        throw new Error("Ya has enviado documentos por este presupuesto. Escríbenos y lo completamos.");
      }
      return { allowedContentTypes: ALLOWED_TYPES, maximumSizeInBytes: MAX_FILE_SIZE };
    }
    if (!parsed.gdprConsent) {
      throw new Error("Debes aceptar el tratamiento de datos para continuar.");
    }
    if (staff.ok) {
      return { allowedContentTypes: [...ALLOWED_TYPES, ...STAFF_EXTRA_TYPES], maximumSizeInBytes: STAFF_MAX_FILE_SIZE };
    }
    const expediente = parsed.kind === "expediente";
    // Expediente público: la puerta pide email antes de subir; sin él no
    // hay a quién mandar el presupuesto y el blob quedaría huérfano.
    if (expediente && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(parsed.email || "").trim())) {
      throw new Error("Indica tu email antes de subir los documentos.");
    }
    return {
      allowedContentTypes: expediente ? [...ALLOWED_TYPES, ...ZIP_TYPES] : ALLOWED_TYPES,
      maximumSizeInBytes: expediente ? EXPEDIENTE_MAX_FILE_SIZE : MAX_FILE_SIZE,
    };
  };

  try {
    const body = (await req.json()) as HandleUploadBody | HandleUploadPresignedBody;
    const mismatch = uploadFlowError(body?.type, clientUploadAccess());
    if (mismatch) return NextResponse.json({ ok: false, error: mismatch }, { status: 409 });

    if (body.type === "blob.generate-presigned-url") {
      // Sin onUploadCompleted no hay callback; la clave solo verificaría uno (y uno
      // falso no casa con «-»). El sufijo aleatorio hace la URL inadivinable.
      const presigned = await handleUploadPresigned({
        body,
        request: req,
        webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY || "-",
        getSignedToken: async (pathname, clientPayload) => {
          const rules = await rulesFor(pathname, clientPayload);
          return {
            token: await issuePrivateUploadToken(pathname, rules),
            urlOptions: { ...rules, addRandomSuffix: true, validUntil: Date.now() + PRESIGNED_UPLOAD_TTL_MS },
          };
        },
      });
      return NextResponse.json(presigned);
    }

    const jsonResponse = await handleUpload({
      body: body as HandleUploadBody,
      request: req,
      // Sufijo aleatorio: la URL de un documento no se puede adivinar.
      onBeforeGenerateToken: async (pathname, clientPayload) => ({ ...(await rulesFor(pathname, clientPayload)), addRandomSuffix: true }),
      onUploadCompleted: async () => {
        // DB record is created via /api/documents/register after upload
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err: any) {
    console.error("[documents/upload]", err);
    return NextResponse.json(
      { ok: false, error: err.message || "Error al subir el archivo. Inténtalo de nuevo." },
      { status: 500 }
    );
  }
}
