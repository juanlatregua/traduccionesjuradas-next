import Link from "next/link";
import type { Metadata } from "next";
import { SchemaFAQ } from "@/components/SchemaFAQ";
import { SchemaBreadcrumbs } from "@/components/SchemaBreadcrumbs";

export const metadata: Metadata = {
  title: "Traducción Jurada Online · MAEC nº 3850 · Francés en 1 día hábil",
  description:
    "Traducciones juradas online por traductor jurado oficial MAEC nº 3850. Sube tu documento, recibe presupuesto gratis al instante. Francés: hasta 5 páginas en 1 día hábil. Desde 30€ + IVA.",
  alternates: { canonical: "https://www.traduccionesjuradas.net/traduccion-jurada-online" },
};

const LANG_COMBOS = [
  { pair: "Español ↔ Italiano", price: "precio cerrado en el día, confirmado por el traductor jurado · desde 40 € + IVA por documento", plazo: "en el presupuesto" },
  { pair: "Español ↔ Inglés", price: "desde 40 € + IVA", plazo: "en el presupuesto" },
  { pair: "Español ↔ Francés", price: "francés → español: 30 € + IVA el documento de 1 página, 40 € + IVA el de 2 · español → francés: desde 35 € + IVA", plazo: "hasta 5 páginas en 1 día hábil" },
  { pair: "Español ↔ Alemán", price: "precio cerrado en el día, confirmado por el traductor jurado · desde 40 € + IVA por documento", plazo: "en el presupuesto" },
  { pair: "Español ↔ Italiano", price: "en el presupuesto", plazo: "en el presupuesto" },
  { pair: "Español ↔ Portugués", price: "desde 40 € + IVA", plazo: "en el presupuesto" },
];

export default function TraduccionJuradaOnlinePage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 lg:py-12 text-sm text-sepia">
      <SchemaBreadcrumbs
        items={[
          { name: "Inicio", url: "https://www.traduccionesjuradas.net/" },
          { name: "Traducción jurada online", url: "https://www.traduccionesjuradas.net/traduccion-jurada-online" },
        ]}
      />
      <SchemaFAQ
        items={[
          {
            question: "¿Recibo la traducción jurada en PDF o en papel?",
            answer: "La entregamos en PDF firmado y sellado; si necesitas papel, lo enviamos por mensajería; el envío en papel se cobra aparte y se suma al presupuesto.",
          },
          {
            question: "¿Qué plazos orientativos manejan?",
            answer: "En francés, hasta 5 páginas se entregan en 1 día hábil. En el resto de idiomas el plazo lo fija el traductor jurado y figura en el presupuesto. Si tienes prisa, la urgencia lleva un recargo que verás en el presupuesto.",
          },
          {
            question: "¿Puedo enviar foto en lugar de escaneo?",
            answer: "Sí, siempre que sea nítida y con sellos visibles. Si hace falta, pediremos un escaneo antes de entregar.",
          },
          {
            question: "¿Cómo pago?",
            answer: "Con tarjeta, transferencia o Bizum, antes de empezar la traducción. El presupuesto es válido 15 días.",
          },
        ]}
      />
      <header className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-bleu">
          Traducción jurada online
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-encre sm:text-4xl">
          Traducción jurada online con entrega en PDF firmado
        </h1>
        <p className="text-sepia">
          Adjunta tu documento y recibe la traducción jurada en PDF firmado y sellado por el traductor jurado. Francés: hasta 5 páginas en 1 día hábil; en otros idiomas, plazo confirmado en el presupuesto.
        </p>
        <div className="flex flex-wrap gap-3 text-xs text-graphite">
          <span>Respuesta en &lt; 30 minutos en horario 09:00-20:00 CET</span>
          <span className="h-1 w-1 rounded-full bg-graphite/30" />
          <span>Entrega online; envío en papel opcional</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link
            href="/presupuesto-instantaneo"
            className="rounded-2xl bg-bleu px-5 py-2 text-xs font-semibold text-white hover:bg-bleu-dark"
          >
            Subir documento y pedir precio
          </Link>
          <a
            href="mailto:hola@traduccionesjuradas.net?subject=Traducción%20jurada%20online"
            className="text-xs font-medium text-bleu underline-offset-2 hover:underline"
          >
            O enviar por email
          </a>
        </div>
      </header>

      <section className="mt-8 space-y-3">
        <h2 className="text-lg font-semibold text-encre">Precios orientativos y plazos</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {LANG_COMBOS.map((item) => (
            <div key={item.pair} className="rounded-xl border border-cream bg-parchment px-3 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-bleu">
                {item.pair}
              </p>
              <p className="text-base font-semibold text-encre">{item.price}</p>
              <p className="text-xs text-sepia">Plazo estimado: {item.plazo}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-graphite">
          Precios para 1 página estándar. Confirmamos importe y plazo al revisar el PDF/imagen. Si tu documento tiene más páginas o incluye apostilla/legalización, te enviamos el precio exacto.
        </p>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-lg font-semibold text-encre">Cómo funciona</h2>
        <ol className="list-decimal pl-5 space-y-2">
          <li>Adjunta tu documento (PDF o foto clara) y elige idiomas.</li>
          <li>Te respondemos con precio cerrado y plazo estimado (normal/urgente).</li>
          <li>Tras confirmar, entregamos la traducción jurada en PDF firmado; en papel si lo necesitas.</li>
        </ol>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-lg font-semibold text-encre">¿Qué documentos traducimos online?</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>Certificados del Registro Civil: nacimiento, matrimonio, defunción, fe de vida.</li>
          <li>Antecedentes penales y apostillas.</li>
          <li>Títulos y certificados académicos.</li>
          <li>Contratos, poderes notariales y documentos mercantiles.</li>
        </ul>
      </section>

      <section className="mt-8 rounded-2xl border border-cream bg-cream p-4">
        <h2 className="text-lg font-semibold text-encre">Si tu idioma es francés</h2>
        <p className="mt-2 text-sm text-sepia">
          <Link href="/traductor-jurado-frances" className="font-semibold text-bleu hover:underline">
            servicio oficial de traducción jurada en francés
          </Link>
          {" "}para ver precio, plazos y documentos habituales. Si tu gestión es local, también
          puedes revisar la página de{" "}
          <Link href="/traduccion-jurada-frances-malaga" className="font-semibold text-bleu hover:underline">
            atención en Málaga
          </Link>
          .
        </p>
      </section>

      <section className="mt-8 rounded-2xl border border-cream bg-card p-4 text-xs text-sepia">
        <p className="font-semibold text-encre">Nota de privacidad</p>
        <p>
          Usamos tus archivos solo para preparar el presupuesto y la traducción. Se transmiten por HTTPS y se eliminan en 30 días o antes si lo pides. PDF firmado digitalmente por traductor jurado; envío en papel opcional.
        </p>
      </section>
    </main>
  );
}
