"use client";

// components/SiteTopBars.tsx — Barras bajo el header. ES: TrustStrip + promo
// Regularización 2026 (fase de subsanación de expedientes, no la solicitud
// inicial: esa cerró el 30-jun-2026, ver /regularizacion-2026). FR: barra de
// confianza francesa (sin la promo española).

import Link from "next/link";
import { TrustStrip } from "@/components/TrustStrip";
import { usePathname } from "next/navigation";
import { useNonFrenchService, useUiLang } from "@/lib/i18n/use-ui-lang";

export default function SiteTopBars() {
  const lang = useUiLang();
  const nonFrench = useNonFrenchService();
  // /q pinta su propia franja según el par del presupuesto (3850 solo con francés).
  if (usePathname()?.startsWith("/q/")) return null;

  if (lang === "fr") {
    return (
      <div className="border-b border-bleu/15 bg-cream/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 py-2 text-center text-xs text-graphite sm:text-sm">
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-or" />Traducteur assermenté MAEC nº 3850</span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-vert" />Prix fixe immédiat</span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-bleu" />Livraison en 1 jour ouvré</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <TrustStrip lang={lang} nonFrench={nonFrench} />
      {lang === "es" && <div className="hidden border-b border-bleu/20 bg-bleu/5 sm:block">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-xs text-encre sm:text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold text-bleu">
            <span className="inline-block h-2 w-2 rounded-full bg-bleu" />
            Regularización 2026
          </span>
          <span className="text-sepia">
            ¿Te ha llegado un requerimiento de subsanación? Responde en el plazo que indica la notificación · 30 € + IVA/doc · entrega 24h
          </span>
          <Link href="/regularizacion-2026" className="font-semibold text-bleu underline-offset-2 hover:underline">
            Ver guía →
          </Link>
        </div>
      </div>}
    </>
  );
}
