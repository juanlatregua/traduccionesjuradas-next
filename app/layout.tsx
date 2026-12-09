import type { Metadata, Viewport } from "next";
import { Source_Sans_3, Libre_Baskerville, Caveat } from "next/font/google";
import dynamic from "next/dynamic";
import "./globals.css";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { CookieBanner } from "@/components/CookieBanner";
import { Header } from "@/components/Header";
import SiteFooter from "@/components/SiteFooter";
import SiteTopBars from "@/components/SiteTopBars";
import { SITE_SEARCH_INDEX } from "@/lib/search/site-index";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import { OfflineBanner } from "@/components/OfflineBanner";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import ProcedenciaTracker from "@/components/ProcedenciaTracker";

const ChatWidget = dynamic(() => import("@/components/ChatWidget"), {
  ssr: false,
});

// Las 3 fuentes reales del sitio, vía next/font (preload + sin render-blocking).
// Antes venían por @import en globals.css (bloqueante) y se cargaban Inter +
// Merriweather sin usar.
const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const baskerville = Libre_Baskerville({
  weight: ["400", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-baskerville",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.traduccionesjuradas.net"),
  title: {
    default: "Traducciones juradas oficiales online | traduccionesjuradas.net",
    template: "%s | traduccionesjuradas.net",
  },
  description:
    "Traducción jurada oficial para trámites en España y en el extranjero. Traductores jurados reales por especialidad e idioma, sin intermediarios opacos.",
  robots: {
    index: true,
    follow: true,
  },
  manifest: "/manifest.webmanifest",
  // Verificación del dominio en Meta (Business Manager → Seguridad → Dominios):
  // prueba de que la web es de HBTJ, exigida para levantar la restricción de
  // Política de comercio que bloquea el remitente de WhatsApp (18-sep-2026).
  // lavori-verificacion + rel="me": prueba de que la web es de Juan para su página
  // de jurado en lavori (orden Juan 30-sep-2026: su web propia va enlazada).
  other: {
    "facebook-domain-verification": "5mofit289uvzwa9yfmdf72mb2fmyxf",
    "lavori-verificacion": "24c1e515e3ae480024f610a44493791b",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "TJ Juradas",
  },
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    shortcut: "/brand/favicon.svg",
    apple: "/icons/apple-touch-icon.png",
    other: [{ rel: "me", url: "https://lavori.es/t/juan-silva-moreno" }],
  },
  openGraph: {
    type: "website",
    locale: "es_ES",
    siteName: "TraduccionesJuradas.net",
    title: "Traducciones juradas oficiales online",
    description:
      "Traducción jurada oficial para trámites en España y en el extranjero. Precio cerrado al instante. Traductores jurados nombrados por el MAEC.",
    url: "https://www.traduccionesjuradas.net",
    images: [
      {
        url: "https://www.traduccionesjuradas.net/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "TraduccionesJuradas.net — Traducciones juradas oficiales online",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Traducciones juradas oficiales online",
    description:
      "Traducción jurada oficial para trámites en España y en el extranjero. Precio cerrado al instante.",
    images: ["https://www.traduccionesjuradas.net/opengraph-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#B8922A",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${sourceSans.variable} ${baskerville.variable} ${caveat.variable}`}>
      <body className="min-h-screen bg-parchment text-sepia">
      {/* SCHEMA ORG / PROFESSIONAL SERVICE — server-render para que lo lean
          crawlers y bots de IA sin ejecutar JS (AEO). Dentro de <body>: como
          hijo directo de <html> el parser lo recoloca y la hidratación lo
          DUPLICABA → Google fusionaba dos #organization con dos ratings
          (error crítico "varias puntuaciones agregadas" en GSC). */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ProfessionalService",
          "@id": "https://www.traduccionesjuradas.net/#organization",
          name: "TraduccionesJuradas.net",
          url: "https://www.traduccionesjuradas.net",
          description:
            "Traducción jurada oficial de francés y otros idiomas realizada por traductores jurados acreditados para trámites en España y en el extranjero.",
          telephone: "+34 951 333 614",
          email: "hola@traduccionesjuradas.net",
          image: "https://www.traduccionesjuradas.net/brand/logo-horizontal.svg",
          priceRange: "€€",
          openingHoursSpecification: {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
            opens: "09:00",
            closes: "20:00",
          },
          areaServed: {
            "@type": "Country",
            name: "España",
          },
          address: {
            "@type": "PostalAddress",
            addressCountry: "ES",
            addressLocality: "Málaga",
            streetAddress: "Calle Esperanto, 9",
            postalCode: "29007",
          },
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: "Traducciones juradas por idioma",
            itemListElement: [
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de francés",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-frances",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de inglés",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-ingles",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de alemán",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-aleman",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de portugués",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-portugues",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de italiano",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-italiano",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de neerlandés",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-neerlandes",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de catalán",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-catalan",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de rumano",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-rumano",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de sueco",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-sueco",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
              {
                "@type": "Offer",
                itemOffered: {
                  "@type": "Service",
                  name: "Traducción jurada de noruego",
                  url: "https://www.traduccionesjuradas.net/traductor-jurado-noruego",
                  provider: { "@id": "https://www.traduccionesjuradas.net/#organization" },
                },
              },
            ],
          },
          // Sin aggregateRating a propósito. Google: "si la entidad reseñada
          // controla las reseñas sobre sí misma, sus páginas con LocalBusiness
          // u Organization NO son elegibles para las estrellas", y prohíbe
          // agregar valoraciones de otras webs (estas venían del perfil de
          // Google Business). Además el layout lo inyectaba en TODAS las
          // páginas, incluidas /aviso-legal y /privacidad, que no tienen
          // reseña alguna. Las reseñas son reales y siguen visibles como
          // texto en TrustStrip, que es donde sí corresponde.
          }),
        }}
      />

      {/* SCHEMA ORG / WEBSITE + SEARCH ACTION — server-render (AEO). */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "TraduccionesJuradas.net",
            url: "https://www.traduccionesjuradas.net",
            potentialAction: {
              "@type": "SearchAction",
              target: "https://www.traduccionesjuradas.net/buscar?q={search_term_string}",
              "query-input": "required name=search_term_string",
            },
          }),
        }}
      />

        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-xl focus:bg-bleu focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Saltar al contenido
        </a>

        <ProcedenciaTracker />
        <Header searchIndex={SITE_SEARCH_INDEX} />
        <SiteTopBars />

        {/* ================= CONTENIDO ================= */}
        <main id="main-content">
          {children}
        </main>

        {/* ================= CHATBOT IA ================= */}
        <ChatWidget />

        {/* ================= WHATSAPP FLOTANTE ================= */}
        <WhatsAppFloat />

        {/* ================= BANNER COOKIES ================= */}
        <CookieBanner />

        {/* ================= OFFLINE BANNER ================= */}
        <OfflineBanner />

        {/* ================= PWA (service worker) ================= */}
        <ServiceWorkerRegister />

        {/* ================= ANALYTICS ================= */}
        <Analytics />
        <SpeedInsights />

        {/* ================= FOOTER — EL PIE DE FIRMA (bilingüe) ================= */}
        <SiteFooter />
      </body>
    </html>
  );
}
