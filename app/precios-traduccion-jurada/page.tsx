import type { Metadata } from "next";
import Link from "next/link";
import { WHATSAPP_LINK } from "@/lib/contact";
import { GOOGLE_RATING } from "@/lib/google-rating";
import dynamic from "next/dynamic";

// La MISMA puerta que la home (components/HomeV2.tsx:8) y /presupuesto-instantaneo.
// Antes esta página tenía su propia calculadora (components/PriceEstimator) con
// motor de precio propio: no aplicaba los suelos del francés, ni los mínimos por
// idioma, ni el recargo de apostilla, así que el mismo PDF salía a 19 € aquí y a
// 42,35 € en la home. Decisión de Juan (28-ago): manda el motor, y calcula la
// página que tiene el motor y el puente con lavori.
//
// Sigue con ssr:false a propósito: así el widget aporta CERO bytes al HTML y el
// SEO de la página (metadata, h1, los 8 h2, la prosa) queda exactamente igual
// que antes del cambio. Eso es lo que hace este trasplante neutro para Google.
const PuertaClient = dynamic(() => import("@/app/presupuesto-instantaneo/PuertaClient"), {
  ssr: false,
});
const mailLink =
  "mailto:hola@traduccionesjuradas.net?subject=Precios%20traducci%C3%B3n%20jurada";


const FR_ROWS: [string, string, string][] = [
  ["Francés → español, 1 página", "30 €", "1 día hábil"],
  ["Francés → español, 2 páginas", "40 €", "1 día hábil"],
  ["Francés → español, con apostilla", "35 €", "1 día hábil"],
  ["Español → francés, 1 página", "desde 35 €", "24 h"],
  ["Español → francés, 2 o más páginas", "desde 55 €", "24 h"],
  ["Contratos y textos largos en francés", "por palabra, mín. 35 €", "48 h"],
];
const OTHER_ROWS: [string, string][] = [
  ["Alemán", "40 €"],
  ["Italiano", "45 €"],
  ["Portugués", "45 €"],
  ["Neerlandés", "45 €"],
  ["Inglés", "40 €"],
  ["Rumano", "40 €"],
];
const EXAMPLES: [string, string][] = [
  ["36,30 €", "Acta de nacimiento francesa, 1 página (30 € + 6,30 € IVA)"],
  ["42,35 €", "Antecedentes penales franceses con apostilla (35 € + 7,35 € IVA)"],
  ["48,40 €", "Título francés de 2 páginas (40 € + 8,40 € IVA)"],
];
const FAQS: [string, string][] = [
  ["¿Cuánto cuesta traducir un documento de francés a español?", "30 € + IVA si tiene una página, 40 € si tiene dos y 35 € si lleva apostilla. Es tarifa fija: el precio no cambia después."],
  ["¿Por qué los demás idiomas dicen «desde»?", "Porque lo traduce un traductor jurado de ese idioma, que confirma el precio cerrado en el día según el documento. Nunca pagas antes de conocerlo."],
  ["¿El precio incluye IVA?", "No. A los precios se suma el 21 % de IVA para clientes en España."],
  ["¿Cuánto tarda?", "El francés, 1 día hábil hasta 5 páginas. En los demás idiomas, el plazo se confirma con el presupuesto."],
  ["¿Es válida ante cualquier organismo español?", "Sí. La firma un traductor jurado nombrado por el MAEC y lleva firma electrónica cualificada que se puede comprobar."],
];
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

export const metadata: Metadata = {
  title: "Precios de traducción jurada 2026: tabla por idioma y documento",
  description:
    "Precios 2026: francés 30 € + IVA por documento de 1 página (40 € dos, 35 € con apostilla); alemán desde 40 €; italiano, portugués y neerlandés desde 45 € + IVA. Precio cerrado antes de pagar.",
  alternates: { canonical: "https://www.traduccionesjuradas.net/precios-traduccion-jurada" },
  openGraph: {
    images: [
      {
        url: "/api/og?title=Precios+de+traducci%C3%B3n+jurada&subtitle=Precio+cerrado+al+instante+seg%C3%BAn+documento+e+idioma",
        width: 1200,
        height: 630,
        alt: "Precios de traducción jurada — TraduccionesJuradas.net",
      },
    ],
  },
};

export default function PreciosTraduccionJuradaPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 lg:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      {/* CABECERA: respuesta directa citable (AEO) */}
      <header className="max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight text-encre sm:text-4xl">
          Precios de traducción jurada 2026
        </h1>
        <p className="mt-2 text-xs text-sepia">
          Actualizado: 10 de diciembre de 2026 · Traductores jurados nombrados por el MAEC · {String(GOOGLE_RATING.stars).replace(".", ",")} ★ en {GOOGLE_RATING.reviews} reseñas de Google
        </p>
        <p className="mt-4 text-base text-encre sm:text-lg">
          Una traducción jurada de francés a español cuesta <strong>30 € + IVA</strong> por documento de 1 página,{" "}
          <strong>40 €</strong> si tiene 2 y <strong>35 €</strong> si lleva apostilla. El alemán, desde <strong>40 €</strong>;
          el italiano, el portugués y el neerlandés, desde <strong>45 €</strong> + IVA por documento. El precio es cerrado y
          lo conoces antes de pagar.
        </p>
      </header>

      <section className="mt-8 rounded-2xl border border-cream bg-card p-4 sm:p-6">
        <h2 className="text-xl font-semibold text-encre">Francés: tarifa fija</h2>
        <table className="mt-3 w-full text-sm text-sepia">
          <thead>
            <tr className="border-b border-cream text-left text-xs">
              <th className="py-2 pr-2 font-semibold">Documento</th>
              <th className="py-2 pr-2 text-right font-semibold">Precio + IVA</th>
              <th className="py-2 font-semibold">Plazo</th>
            </tr>
          </thead>
          <tbody>
            {FR_ROWS.map(([doc, price, time]) => (
              <tr key={doc} className="border-b border-cream last:border-0">
                <td className="py-2 pr-2">{doc}</td>
                <td className="whitespace-nowrap py-2 pr-2 text-right font-semibold text-encre">{price}</td>
                <td className="whitespace-nowrap py-2">{time}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-sepia">
          Certificados, actas, títulos, expedientes y antecedentes. El francés lo traduce y firma Juan Silva Moreno, traductor
          jurado de francés n.º 3850 del MAEC. Entrega en 1 día hábil hasta 5 páginas.
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-cream bg-card p-4 sm:p-6">
        <h2 className="text-xl font-semibold text-encre">Otros idiomas: desde, por documento</h2>
        <table className="mt-3 w-full text-sm text-sepia">
          <thead>
            <tr className="border-b border-cream text-left text-xs">
              <th className="py-2 pr-2 font-semibold">Idioma ↔ español</th>
              <th className="py-2 pr-2 text-right font-semibold">Desde + IVA</th>
              <th className="py-2 font-semibold">Plazo</th>
            </tr>
          </thead>
          <tbody>
            {OTHER_ROWS.map(([lang, price]) => (
              <tr key={lang} className="border-b border-cream last:border-0">
                <td className="py-2 pr-2">{lang}</td>
                <td className="whitespace-nowrap py-2 pr-2 text-right font-semibold text-encre">{price}</td>
                <td className="py-2">en el presupuesto</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-sepia">
          El traductor jurado de cada idioma confirma el precio cerrado y el plazo en el día, antes de que pagues.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-encre">Cuánto pagas al final: ejemplos</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {EXAMPLES.map(([total, desc]) => (
            <div key={total} className="rounded-2xl border border-cream bg-card p-4">
              <p className="whitespace-nowrap text-2xl font-bold text-encre">{total}</p>
              <p className="mt-1 text-xs text-sepia">{desc}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-sepia">
          IVA del 21 % para clientes en España. El precio en papel o con envío se indica en el presupuesto.
        </p>
      </section>

      <section className="mt-10 space-y-2 text-sm text-sepia">
        <h2 className="text-lg font-semibold text-encre">Qué incluye el precio</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Traducción jurada firmada por un traductor jurado nombrado por el Ministerio de Asuntos Exteriores.</li>
          <li>PDF con firma electrónica cualificada, válido ante organismos, notarios y consulados en España.</li>
          <li>Precio cerrado antes de pagar: lo que ves es lo que pagas.</li>
          <li>Pago con tarjeta, Bizum o transferencia.</li>
        </ul>
      </section>

      {/* BLOQUES DE PRECIOS */}
      <section className="mt-10 grid gap-6 md:grid-cols-2 text-sm text-sepia">
        {/* REGISTRO CIVIL */}
        <div className="rounded-2xl border border-cream bg-card p-4">
          <h2 className="text-base font-semibold text-encre">
            Certificados del Registro Civil
          </h2>
          <p className="mt-2">
            Certificados breves de nacimiento, matrimonio, defunción,
            antecedentes penales o fe de vida y estado.
          </p>
          <ul className="mt-2 list-disc pl-5 space-y-1 text-xs">
            <li>
              <strong>Idiomas más habituales</strong>: francés, alemán, inglés.
            </li>
            <li>
              <strong>Precio cerrado</strong> por certificado breve que
              se confirma al analizar el documento.
            </li>
            <li>
              Si el certificado tiene varias páginas o anotaciones extensas,
              puede ajustarse el presupuesto.
            </li>
          </ul>
        </div>

        {/* EXPEDIENTES ACADÉMICOS */}
        <div className="rounded-2xl border border-cream bg-card p-4">
          <h2 className="text-base font-semibold text-encre">
            Títulos y expedientes académicos
          </h2>
          <p className="mt-2">
            Títulos universitarios, certificados de notas, &quot;transcripts&quot;,
            planes de estudios y certificados de idiomas (DELF/DALF, Goethe,
            Cambridge, etc.).
          </p>
          <ul className="mt-2 list-disc pl-5 space-y-1 text-xs">
            <li>
              Suelen presupuestarse en función del número de páginas o palabras.
            </li>
            <li>
              Es frecuente aplicar un precio por conjunto (título + notas +
              certificados complementarios).
            </li>
          </ul>
        </div>

        {/* DOCUMENTOS LABORALES */}
        <div className="rounded-2xl border border-cream bg-card p-4">
          <h2 className="text-base font-semibold text-encre">
            Documentos laborales y económicos
          </h2>
          <p className="mt-2">
            Contratos de trabajo, nóminas, certificados de empresa, &quot;attestations
            de salaire&quot;, declaraciones de ingresos y medios económicos.
          </p>
          <ul className="mt-2 list-disc pl-5 space-y-1 text-xs">
            <li>
              Muy habituales en expedientes de extranjería y teletrabajo desde
              el extranjero.
            </li>
            <li>
              Se puede aplicar un precio por paquete cuando se trata de varias
              nóminas o certificados similares.
            </li>
          </ul>
        </div>

        {/* DOCUMENTOS JURÍDICOS Y MERCANTILES */}
        <div className="rounded-2xl border border-cream bg-card p-4">
          <h2 className="text-base font-semibold text-encre">
            Documentos jurídicos y mercantiles
          </h2>
          <p className="mt-2">
            Sentencias, autos, poderes notariales, escrituras,{" "}
            <Link
              href="/traduccion-jurada-de-estatutos-sociales"
              className="font-medium text-bleu hover:underline"
            >
              traducción jurada de estatutos sociales
            </Link>
            , cuentas anuales, actas y otro documento mercantil.
          </p>
          <ul className="mt-2 list-disc pl-5 space-y-1 text-xs">
            <li>
              La extensión y complejidad jurídica influyen de forma directa en
              el precio.
            </li>
            <li>
              En empresas que quieren operar en España, es habitual preparar un
              presupuesto global para todo el dossier.
            </li>
          </ul>
        </div>
      </section>

      {/* PAQUETES / CASOS COMPLEJOS */}
      <section className="mt-10 space-y-4 text-sm text-sepia">
        <h2 className="text-lg font-semibold text-encre">
          Paquetes completos de documentos (teletrabajo, extranjería, herencias…)
        </h2>
        <p>
          En muchos casos no se trata de un solo documento aislado, sino de un
          <strong>paquete completo</strong>: por ejemplo, expedientes para{" "}
          <strong>teletrabajar en España desde Marruecos u otros países</strong>,
          reagrupación familiar, nacionalidad o herencias con documentos de
          varios países.
        </p>
        <p>
          En estos casos, solemos preparar un presupuesto conjunto para todos
          los documentos necesarios (medios económicos, certificados del
          Registro Civil, antecedentes penales, documentos mercantiles, etc.),
          de manera que tengas una visión clara del coste total.
        </p>
        <p className="text-xs text-sepia">
          Si te encuentras en una situación así, puedes indicarnos que se trata
          de un <strong>paquete de documentos para un expediente concreto</strong>
          y prepararemos un presupuesto global en lugar de ir documento por
          documento.
        </p>
      </section>

      <section className="mt-10 text-sm text-sepia">
        <h2 className="text-lg font-semibold text-encre">Preguntas frecuentes sobre precios</h2>
        {FAQS.map(([q, a]) => (
          <details key={q} className="border-b border-cream py-3">
            <summary className="cursor-pointer font-semibold text-encre">{q}</summary>
            <p className="mt-2">{a}</p>
          </details>
        ))}
      </section>

      {/* LA PUERTA — misma que la home. `source` para saber por fin si esta
          página convierte: hasta hoy la atribución no se guardaba (ver la nota
          de app/api/documents/register/route.ts). */}
      <PuertaClient purpose={null} source="precios" />

      {/* CTA FINAL */}
      <section className="mt-12 rounded-3xl border border-cream bg-cream p-6 text-sm">
        <h2 className="text-lg font-semibold text-bleu">
          ¿Quieres saber cuánto costaría tu traducción jurada?
        </h2>
        <p className="mt-1 text-encre">
          Envíanos tus documentos (o fotos claras) y te responderemos con un
          precio cerrado y un plazo aproximado. No hace falta que lo tengas todo
          decidido: podemos orientarte sobre qué es imprescindible traducir para
          tu expediente.
        </p>
        <p className="mt-2 text-encre">
          ¿Buscas un{" "}
          <Link
            href="/traducciones-juradas-baratas"
            className="font-semibold text-bleu hover:underline"
          >
            precio ajustado sin renunciar a la validez oficial
          </Link>
          ? Te explicamos cómo trabajamos directamente con el traductor jurado, sin
          intermediarios.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Link
            href="/presupuesto-instantaneo"
            className="rounded-2xl bg-bleu px-5 py-2 text-xs font-semibold text-white hover:bg-bleu-dark"
          >
            Obtener presupuesto instantáneo
          </Link>
          <a
            href={mailLink}
            className="text-xs font-medium text-bleu underline-offset-2 hover:underline"
          >
            Enviar documentos por email
          </a>
          <a
            href={WHATSAPP_LINK}
            className="text-xs font-medium text-bleu underline-offset-2 hover:underline"
          >
            O enviar fotos por WhatsApp
          </a>
        </div>
        <p className="mt-2 text-[11px] text-sepia">
          Damos prioridad a las consultas por email y WhatsApp para poder
          revisar tus documentos con calma y ofrecerte un presupuesto ajustado.
        </p>
      </section>
    </main>
  );
}
