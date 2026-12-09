// app/traducciones-juradas-baratas/page.tsx
import Link from "next/link";
import type { Metadata } from "next";
import { WHATSAPP_LINK } from "@/lib/contact";
import { SchemaFAQ } from "@/components/SchemaFAQ";

export const metadata: Metadata = {
  title: "Traducciones Juradas Baratas 2026: desde 30 € · Tabla de Precios (MAEC)",
  description:
    "Precio de la traducción jurada en 2026: desde 30 € + IVA el documento en francés, con traductor jurado nombrado por el MAEC y trato directo, sin agencia. Tabla de precios por idioma y presupuesto cerrado al instante.",
  alternates: { canonical: "https://www.traduccionesjuradas.net/traducciones-juradas-baratas" },
};

const FAQ_ITEMS = [
  {
    question: "¿Cuánto cuesta una traducción jurada en 2026?",
    answer:
      "En 2026, una traducción jurada de francés a español cuesta 30 € + IVA el documento de 1 página, 40 € + IVA el de 2 páginas y 35 € + IVA la misma hoja por las dos caras (anverso y reverso); si lleva apostilla, +5 € por documento. Del alemán, desde 40 € + IVA por documento, del inglés, italiano, portugués y rumano, desde 40 € + IVA, y del neerlandés, desde 45 € + IVA. El precio cerrado se muestra antes de pagar y el francés se entrega en 1 día hábil hasta 5 páginas.",
  },
  {
    question: "¿Cuál es el precio de una traducción jurada?",
    answer:
      "El precio mínimo es desde 30 € + IVA por documento de 1 página en francés (a español); en alemán, desde 40 € por documento, en inglés, italiano, portugués y rumano, desde 40 €, y en neerlandés, desde 45 €, con precio cerrado en el día y confirmado por el traductor jurado. El precio exacto depende del idioma, el tipo de documento, la extensión y el plazo de entrega. En algunos casos, como el francés gestionado directamente con el traductor jurado sin intermediarios, el precio puede ser más ajustado.",
  },
  {
    question: "¿Una traducción jurada “barata” puede ser válida?",
    answer:
      "Puede ser válida si está realizada por un traductor jurado oficial y cumple formato, fidelidad y requisitos del organismo de destino. Lo importante no es el adjetivo, sino la validez legal.",
  },
  {
    question: "¿Qué necesitáis para dar precio exacto?",
    answer:
      "Una foto o escaneo legible del documento, el idioma de destino y si lo necesitas urgente. Con eso te damos un presupuesto personalizado.",
  },
  {
    question: "¿Entregáis en papel o en PDF?",
    answer:
      "Normalmente entregamos en PDF firmado digitalmente. Si necesitas copia en papel, podemos gestionarla según el caso.",
  },
];

export default function TraduccionesJuradasBaratas() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 text-encre">
      <SchemaFAQ id="faq-traducciones-juradas-baratas" items={FAQ_ITEMS} />
      {/* TÍTULO */}
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
        Traducciones juradas con precio ajustado
      </h1>

      <p className="mt-4 text-lg text-sepia">
        Una traducción jurada barata y válida cuesta{" "}
        <strong>desde 30 € por documento</strong> cuando la hace directamente
        un <strong>traductor jurado nombrado por el MAEC</strong>, sin agencia
        intermediaria. Si buscas <strong>traducciones juradas baratas</strong>,
        ese es nuestro enfoque: un{" "}
        <strong>precio ajustado y transparente</strong>, manteniendo siempre la{" "}
        <strong>validez legal</strong> de la traducción.
      </p>

      {/* BLOQUE CLARIDAD */}
      <section className="mt-8 rounded-2xl border border-cream bg-parchment p-6">
        <h2 className="text-xl font-semibold">
          ¿Qué significa “precio ajustado” en una traducción jurada?
        </h2>
        <p className="mt-3 text-sepia">
          Una traducción jurada válida debe estar realizada y firmada por un{" "}
          <strong>traductor jurado nombrado oficialmente</strong>. Por eso, hay
          un coste mínimo real asociado a la responsabilidad legal, el formato y
          la fidelidad del documento.
        </p>
        <p className="mt-3 text-sepia">
          Si encuentras precios extremadamente bajos, suele haber{" "}
          <strong>intermediación</strong>, automatismos o{" "}
          <strong>riesgo de que no sea aceptada</strong> por el organismo donde
          la presentes.
        </p>
      </section>

      {/* PRECIO */}
      <section id="precios" className="mt-8 scroll-mt-24">
        <h2 className="text-xl font-semibold">
          Precio de la traducción jurada en 2026
        </h2>
        <p className="mt-3 font-medium text-encre">
          Una traducción jurada de francés a español cuesta 30 € + IVA
          el documento de 1 página, 40 € + IVA el de 2 y 35 € + IVA la misma hoja por las dos caras (+5 € si lleva apostilla); en alemán, desde 40 € + IVA, y en
          otros idiomas desde 40 € + IVA por documento. La firma un traductor jurado nombrado por
          el MAEC, así que ese es el suelo real de una traducción válida.
        </p>
        <p className="mt-3 text-sepia">
          El precio depende del idioma, el tipo de documento, la extensión y el
          plazo de entrega. Como referencia orientativa:
        </p>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-cream">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Precios de la traducción jurada en 2026</caption>
            <thead className="bg-parchment text-encre">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Documento</th>
                <th scope="col" className="px-4 py-3 font-semibold">Precio (IVA no incluido)</th>
                <th scope="col" className="px-4 py-3 font-semibold">Plazo</th>
              </tr>
            </thead>
            <tbody className="text-sepia">
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Francés → español, documento de 1 página (certificado, acta, título, antecedentes)</td>
                <td className="px-4 py-3">30 €</td>
                <td className="px-4 py-3">1 día hábil (hasta 5 páginas)</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Francés → español, documento de 2 páginas</td>
                <td className="px-4 py-3">40 €</td>
                <td className="px-4 py-3">1 día hábil</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Francés → español, misma hoja por las dos caras (anverso y reverso)</td>
                <td className="px-4 py-3">35 €</td>
                <td className="px-4 py-3">1 día hábil</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Francés → español, documento largo (más de 900 palabras)</td>
                <td className="px-4 py-3">55 €</td>
                <td className="px-4 py-3">1-2 días hábiles</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Extracto Kbis / registro mercantil francés de 1 página</td>
                <td className="px-4 py-3">35 €</td>
                <td className="px-4 py-3">1 día hábil</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Extracto bancario francés</td>
                <td className="px-4 py-3">30 € por extracto (desde 15 € en lotes de 5 o más)</td>
                <td className="px-4 py-3">1-2 días hábiles</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Documento con apostilla</td>
                <td className="px-4 py-3">+5 € por documento (la apostilla no cuenta como página)</td>
                <td className="px-4 py-3">—</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Contratos, escrituras, poderes y sentencias en francés</td>
                <td className="px-4 py-3">por palabras, desde 0,08 € por palabra</td>
                <td className="px-4 py-3">según extensión</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Alemán → español</td>
                <td className="px-4 py-3">desde 40 € + IVA por documento, precio cerrado en el día</td>
                <td className="px-4 py-3">2-3 días hábiles</td>
              </tr>
              <tr className="border-t border-cream">
                <td className="px-4 py-3">Inglés, italiano, portugués y rumano → español</td>
                <td className="px-4 py-3">desde 40 € por documento, precio cerrado en el día</td>
                <td className="px-4 py-3">2-3 días hábiles</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-sepia">
          Tarifa vigente en diciembre de 2026. El precio cerrado de tu
          documento se muestra antes de pagar.
        </p>

        <p className="mt-4 text-lg font-semibold text-encre">
          💶 Precio mínimo orientativo: <strong>desde 30 € por documento</strong>.
        </p>

        <p className="mt-3 text-sepia">
          En algunos casos (por ejemplo <strong>francés</strong>), podemos
          ofrecer un precio más ajustado cuando el encargo se gestiona{" "}
          <strong>directamente</strong> con el traductor jurado, sin
          intermediarios.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Link
            href="/documentos-oficiales/certificado-de-nacimiento"
            className="rounded-2xl border border-cream bg-card p-4 text-sm shadow-sm hover:shadow-md"
          >
            <p className="font-semibold text-encre">
              Traducción jurada de certificado de nacimiento
            </p>
            <p className="mt-1 text-sepia">
              Ejemplos, requisitos y cómo pedir presupuesto.
            </p>
          </Link>

          <Link
            href="/documentos-oficiales/documentos-academicos"
            className="rounded-2xl border border-cream bg-card p-4 text-sm shadow-sm hover:shadow-md"
          >
            <p className="font-semibold text-encre">
              Traducción jurada de título universitario
            </p>
            <p className="mt-1 text-sepia">
              Qué suele incluir y cómo calcular el precio.
            </p>
          </Link>
        </div>
      </section>

      {/* POR QUÉ AJUSTADO */}
      <section className="mt-8">
        <h2 className="text-xl font-semibold">
          ¿Por qué podemos ofrecer precios ajustados?
        </h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sepia">
          <li>Trabajamos directamente con traductores jurados oficiales.</li>
          <li>Sin intermediarios ni “plataformas” que encarecen el servicio.</li>
          <li>Entrega habitual en PDF firmado digitalmente.</li>
          <li>Gestión online ágil para reducir tiempos y costes innecesarios.</li>
        </ul>
      </section>

      {/* FAQ */}
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Preguntas frecuentes</h2>

        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-cream bg-card p-5">
            <h3 className="font-semibold text-encre">
              ¿Una traducción jurada “barata” puede ser válida?
            </h3>
            <p className="mt-2 text-sm text-sepia">
              Puede ser válida si está realizada por un traductor jurado oficial
              y cumple formato, fidelidad y requisitos del organismo de destino.
              Lo importante no es el adjetivo, sino la{" "}
              <strong>validez legal</strong>.
            </p>
          </div>

          <div className="rounded-2xl border border-cream bg-card p-5">
            <h3 className="font-semibold text-encre">
              ¿Qué necesitáis para dar precio exacto?
            </h3>
            <p className="mt-2 text-sm text-sepia">
              Una foto o escaneo legible del documento, el idioma de destino, y
              si lo necesitas urgente. Con eso te damos un{" "}
              <strong>presupuesto personalizado</strong>.
            </p>
          </div>

          <div className="rounded-2xl border border-cream bg-card p-5">
            <h3 className="font-semibold text-encre">
              ¿Entregáis en papel o en PDF?
            </h3>
            <p className="mt-2 text-sm text-sepia">
              Normalmente entregamos en <strong>PDF firmado digitalmente</strong>.
              Si necesitas copia en papel, podemos gestionarla según el caso.
            </p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mt-10 rounded-3xl bg-encre p-6 text-parchment">
        <h2 className="text-xl font-semibold">
          Solicita tu presupuesto personalizado
        </h2>
        <p className="mt-2 text-sm text-cream">
          Envíanos tu documento y te indicaremos el precio exacto y el plazo de
          entrega, sin compromiso.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/presupuesto-instantaneo"
            className="rounded-2xl bg-bleu px-5 py-2 text-sm font-semibold text-white hover:bg-bleu"
          >
            Pedir presupuesto
          </Link>

          <a
            href={WHATSAPP_LINK}
            className="rounded-2xl border border-cream px-5 py-2 text-sm font-semibold text-parchment hover:bg-encre"
          >
            Consultar por WhatsApp
          </a>

          <Link
            href="/traductor-jurado-frances"
            className="rounded-2xl border border-cream px-5 py-2 text-sm font-semibold text-parchment hover:bg-encre"
          >
            Servicio oficial de francés
          </Link>
        </div>

        <p className="mt-3 text-xs text-cream">
          Consejo: si adjuntas el documento (foto/escaneo) y nos indicas el país
          u organismo donde lo presentarás, podremos ajustar mejor el presupuesto.
        </p>
      </section>
    </main>
  );
}
