"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, Camera, FileText, X, Loader2 } from "lucide-react";
import { puertaT, type PuertaLang } from "@/lib/i18n/puerta";

type UploadedFile = {
  file: File;
  preview: string;
  documentId?: string;
};

type Props = {
  onUploadComplete: (
    documentId: string,
    sessionToken: string,
    fileSize?: number,
    fileName?: string
  ) => void;
  sessionToken: string | null;
  onSessionToken: (token: string) => void;
  disabled?: boolean;
  gdprConsent?: boolean;
  onGdprConsentChange?: (consent: boolean) => void;
  source?: string | null;
  lang?: PuertaLang;
  // Email del cliente, si su producto lo pidió antes de subir. La puerta lo pasa
  // para que la fila nazca con lead; el lector de requerimientos no lo pide y lo
  // omite. Opcional a propósito: este uploader lo comparten los dos.
  clientEmail?: string | null;
  // Puerta (4-sep-2026): consentimiento LSSI y par de idiomas declarados ANTES
  // de subir. Con `gate="puerta"` el registro los exige.
  marketingConsent?: boolean;
  sourceLanguage?: string | null;
  targetLanguage?: string | null;
  gate?: "puerta" | null;
  // Plazo del cliente (puerta): ASAP | DATE | FLEXIBLE + fecha YYYY-MM-DD.
  urgency?: string | null;
  neededBy?: string | null;
  // Motivo del bloqueo, para que `disabled` no sea un gris mudo.
  disabledReason?: string;
  // Puerta: la casilla RGPD la pinta el padre (junto a la de contacto).
  hideConsent?: boolean;
  // Puerta: tocar la zona bloqueada no es mudo, avisa al padre (que enseña qué
  // falta y lleva el foco al primer campo). Sin esto, bloqueada = inerte.
  onBlockedTap?: () => void;
  // Texto «Falta: …» dentro de la zona (solo tras un toque bloqueado).
  blockedMessage?: string | null;
  // Contador: cada incremento abre el selector de archivos.
  openRequest?: number;
};

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ACCEPTED_TYPES = ".pdf,.jpg,.jpeg,.png,.heic,.tiff,.tif,.webp";

export default function DocumentUploader({
  onUploadComplete,
  sessionToken,
  onSessionToken,
  disabled,
  gdprConsent: externalGdprConsent,
  onGdprConsentChange,
  source,
  lang = "es",
  clientEmail,
  marketingConsent,
  sourceLanguage,
  targetLanguage,
  gate,
  urgency,
  neededBy,
  disabledReason,
  hideConsent,
  onBlockedTap,
  blockedMessage,
  openRequest = 0,
}: Props) {
  const t = puertaT[lang];
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<UploadedFile | null>(null);
  const [internalGdprConsent, setInternalGdprConsent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  // Use external consent if provided, otherwise use internal state
  const gdprConsent = externalGdprConsent ?? internalGdprConsent;
  const setGdprConsent = onGdprConsentChange ?? setInternalGdprConsent;

  const blocked = Boolean(disabled || !gdprConsent);
  const tapBlocked = blocked && Boolean(onBlockedTap);
  const openPicker = () => {
    if (blocked) {
      onBlockedTap?.();
      return;
    }
    inputRef.current?.click();
  };
  useEffect(() => {
    if (openRequest > 0 && !blocked) inputRef.current?.click();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest]);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);

      // `disabled` solo pintaba opacidad + pointer-events: un drag&drop o la
      // cámara podían saltárselo y subir igualmente. El guard va aquí. Y avisa:
      // por teclado el diálogo de archivos SÍ se abre (pointer-events no lo
      // frena), así que sin mensaje el usuario elegía un fichero y no pasaba nada.
      if (disabled) {
        setError(disabledReason || null);
        return;
      }

      if (file.size === 0) {
        setError(t.errEmpty);
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        setError(t.errTooLarge);
        return;
      }

      if (!gdprConsent) {
        setError(t.errGdpr);
        return;
      }

      // Preview
      const preview = file.type.startsWith("image/")
        ? URL.createObjectURL(file)
        : "";

      setUploadedFile({ file, preview });
      setUploading(true);

      try {
        // 1. Upload directly to Vercel Blob (bypasses 4.5MB serverless limit)
        const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120);
        const pathname = `ia-documents/${Date.now()}-${safeName}`;
        // Import diferido: el cliente de Blob pesa ~35 KB y solo hace falta al subir.
        const { upload } = await import("@vercel/blob/client");
        const blob = await upload(pathname, file, {
          access: "public",
          handleUploadUrl: "/api/documents/upload",
          clientPayload: JSON.stringify({ gdprConsent: true, sessionToken }),
        });

        // 2. Register document in DB
        const res = await fetch("/api/documents/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            blobUrl: blob.url,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type,
            sessionToken,
            gdprConsent: true,
            source,
            clientEmail: clientEmail || undefined,
            marketingConsent: marketingConsent || undefined,
            sourceLanguage: sourceLanguage || undefined,
            targetLanguage: targetLanguage || undefined,
            gate: gate || undefined,
            urgency: urgency || undefined,
            neededBy: neededBy || undefined,
          }),
        });

        const data = await res.json();

        if (!data.ok) {
          setError(data.error || t.errUpload);
          setUploadedFile(null);
          return;
        }

        setUploadedFile((prev) =>
          prev ? { ...prev, documentId: data.documentId } : null
        );

        if (data.sessionToken) {
          onSessionToken(data.sessionToken);
        }

        onUploadComplete(data.documentId, data.sessionToken, file.size, file.name);
      } catch {
        setError(t.errConn);
        setUploadedFile(null);
      } finally {
        setUploading(false);
      }
    },
    [gdprConsent, sessionToken, onSessionToken, onUploadComplete, source, t, clientEmail, marketingConsent, sourceLanguage, targetLanguage, gate, urgency, neededBy, disabled, disabledReason]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleFile(file);
      e.target.value = "";
    },
    [handleFile]
  );

  const removeFile = () => {
    if (uploadedFile?.preview) URL.revokeObjectURL(uploadedFile.preview);
    setUploadedFile(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {/* RGPD Consent */}
      {!hideConsent && (
      <label className="flex items-start gap-3 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={gdprConsent}
          onChange={(e) => setGdprConsent(e.target.checked)}
          className="mt-1 h-4 w-4 rounded border-graphite/40 text-bleu focus:ring-bleu"
        />
        <span className="text-xs text-graphite leading-relaxed">
          {t.gdprConsent}{" "}
          <a href="/privacidad" className="text-bleu underline" target="_blank">
            {t.gdprPrivacyLink}
          </a>
          .
        </span>
      </label>
      )}

      {/* Drop zone */}
      {!uploadedFile && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`
            relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed
            px-6 py-6 transition-all duration-200 cursor-pointer
            ${
              dragOver
                ? "border-bleu bg-bleu/[0.04] scale-[1.01]"
                : "border-bleu/30 bg-card hover:border-bleu/60"
            }
            ${blocked ? (tapBlocked ? "opacity-80" : "opacity-50") : ""}
            ${blocked && !tapBlocked ? "pointer-events-none" : ""}
          `}
          onClick={openPicker}
          role="button"
          // Bloqueada hasta aceptar la privacidad: inactiva de verdad (WCAG 1.4.3 exime
          // a los controles inactivos del contraste) en vez de solo verse apagada.
          aria-disabled={blocked}
          tabIndex={blocked && !tapBlocked ? -1 : 0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openPicker();
            }
          }}
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-bleu/10">
            <Upload className="h-5 w-5 text-bleu" />
          </div>
          <div className="text-center">
            <p className="font-baskerville text-base text-bleu">{t.dropTitle}</p>
            <p className="mt-0.5 text-xs text-graphite">{t.dropHint}</p>
          </div>
          <p className="text-center text-sm font-medium text-encre">{t.reviewDocs}</p>

          {/* Buttons row */}
          <div className="flex flex-wrap items-center justify-center gap-3 mt-1">
            <button
              type="button"
              disabled={blocked && !tapBlocked}
              aria-disabled={blocked}
              onClick={(e) => {
                e.stopPropagation();
                openPicker();
              }}
              className="rounded-lg border border-bleu/20 bg-white px-4 py-2 text-sm font-medium text-bleu shadow-sm hover:bg-bleu/5 transition-colors"
            >
              <FileText className="mr-2 inline h-4 w-4" />
              {t.selectFile}
            </button>

            {/* Camera button — only shown on mobile via CSS */}
            <button
              type="button"
              disabled={blocked && !tapBlocked}
              aria-disabled={blocked}
              onClick={(e) => {
                e.stopPropagation();
                if (blocked) {
                  onBlockedTap?.();
                  return;
                }
                cameraRef.current?.click();
              }}
              className="rounded-lg border border-bleu/20 bg-white px-4 py-2 text-sm font-medium text-bleu shadow-sm hover:bg-bleu/5 transition-colors sm:hidden"
            >
              <Camera className="mr-2 inline h-4 w-4" />
              {t.takePhoto}
            </button>
          </div>

          {blocked && blockedMessage && (
            <p role="alert" className="w-full rounded-lg border border-rouge/30 bg-rouge/5 px-3 py-2 text-center text-sm font-medium text-rouge">
              {blockedMessage}
            </p>
          )}

          {/* Hidden inputs */}
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            onChange={handleInputChange}
            className="hidden"
            aria-hidden="true"
          />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleInputChange}
            className="hidden"
            aria-hidden="true"
          />
        </div>
      )}

      {!uploadedFile && (
        <p className="text-center text-xs text-graphite">
          {t.scanGuidePre}{" "}
          <a
            href="/como-escanear-bien"
            className="text-bleu underline underline-offset-2 hover:text-bleu-light"
          >
            {t.scanGuideLink}
          </a>
        </p>
      )}

      {/* La puerta analiza UN documento: un expediente de muchos ficheros o muy
          pesado va a /expediente (subida directa a Blob, varios a la vez). */}
      {!uploadedFile && (
        <p className="text-center text-xs text-graphite">
          {t.manyDocsPre}{" "}
          <a
            href={`/expediente${clientEmail ? `?email=${encodeURIComponent(clientEmail)}` : ""}`}
            className="font-semibold text-bleu underline underline-offset-2 hover:text-bleu-light"
          >
            {t.manyDocsLink}
          </a>
        </p>
      )}

      {/* Uploaded file preview */}
      {uploadedFile && (
        <div className="flex items-center gap-4 rounded-xl border border-bleu/20 bg-card p-4 shadow-paper">
          {uploadedFile.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={uploadedFile.preview}
              alt="Preview"
              className="h-16 w-16 rounded-lg object-cover border border-cream"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-bleu/10">
              <FileText className="h-8 w-8 text-bleu" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="font-medium text-encre truncate">
              {uploadedFile.file.name}
            </p>
            <p className="text-xs text-graphite">
              {(uploadedFile.file.size / 1024 / 1024).toFixed(1)} MB
            </p>
            {uploading && (
              <div className="mt-2 flex items-center gap-2 text-sm text-bleu">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.uploading}
              </div>
            )}
          </div>
          {!uploading && (
            <button
              onClick={removeFile}
              className="rounded-full p-1 text-graphite hover:bg-cream transition-colors"
              aria-label="Eliminar archivo"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="rounded-lg border border-rouge/20 bg-rouge/5 px-4 py-3 text-sm text-rouge">
          {error}
        </div>
      )}
    </div>
  );
}
