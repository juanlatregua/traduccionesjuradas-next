const isDev = process.argv.indexOf('dev') !== -1
const isBuild = process.argv.indexOf('build') !== -1

if (!process.env.VELITE_STARTED && (isDev || isBuild)) {
  process.env.VELITE_STARTED = '1'
  const { build } = await import('velite')
  await build({ watch: isDev, clean: !isDev })
}

export const LECTURA_ROUTES = [
  "/api/zona-traductor/lectura",
  "/api/zona-traductor/expediente/agrupar",
  "/api/entrada/**",
  "/api/cron/justificantes",
  "/api/puerta/request-quote",
  "/revisar-presupuesto",
  "/api/motor/asistente/lecturas",
]
export const LECTURA_MODULES = [
  "./node_modules/pdf-lib/**",
  "./node_modules/@pdf-lib/**",
  "./node_modules/pako/**",
  "./node_modules/tslib/**",
  "./node_modules/sharp/**",
  "./node_modules/@img/**",
  "./node_modules/detect-libc/**",
  "./node_modules/semver/**",
  "./node_modules/heic-convert/**",
  "./node_modules/heic-decode/**",
  "./node_modules/libheif-js/**",
  "./node_modules/jpeg-js/**",
  "./node_modules/pngjs/**",
  "./node_modules/pdf-parse/**",
  "./node_modules/debug/**",
  "./node_modules/ms/**",
  "./node_modules/node-ensure/**",
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // The reading worker loads these with createRequire at run time: nothing imports them statically.
  // Every route that launches a reading needs them.
  experimental: {
    outputFileTracingIncludes: Object.fromEntries(LECTURA_ROUTES.map((route) => [route, LECTURA_MODULES])),
  },

  async headers() {
    const noindexHeader = {
      key: "X-Robots-Tag",
      value: "noindex, nofollow",
    };

    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://www.paypal.com https://www.paypalobjects.com https://www.googletagmanager.com https://www.google-analytics.com https://va.vercel-scripts.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com https://www.google-analytics.com https://www.googletagmanager.com https://*.stripe.com https://*.paypal.com https://*.paypalobjects.com https://lh3.googleusercontent.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://*.public.blob.vercel-storage.com https://vercel.com https://api.stripe.com https://*.paypal.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://vitals.vercel-insights.com",
      "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://www.paypal.com https://*.public.blob.vercel-storage.com https://www.googletagmanager.com https://sis.redsys.es https://sis-t.redsys.es",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.stripe.com https://www.paypal.com https://sis.redsys.es https://sis-t.redsys.es",
      "frame-ancestors 'self'",
    ].join("; ");

    const securityHeaders = [
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy-Report-Only", value: csp },
    ];

    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/area-cliente/:path*",
        headers: [noindexHeader],
      },
      {
        source: "/zona-traductor/:path*",
        headers: [noindexHeader],
      },
      {
        source: "/admin/:path*",
        headers: [noindexHeader],
      },
      {
        source: "/acceso",
        headers: [noindexHeader],
      },
      {
        source: "/q/:path*",
        headers: [noindexHeader],
      },
      {
        source: "/pedido/:path*",
        headers: [noindexHeader],
      },
      {
        // El service worker no debe quedarse pegado en caché: que cada visita
        // revalide para que una versión nueva se active sin esperas.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },

  async rewrites() {
    // Bloque /uge-ce/* delegado a un proyecto Vercel independiente
    // (repo: juanlatregua/traduccionesjuradas-uge, basePath /uge-ce).
    // El proxy se hace server-side: el usuario nunca ve la URL de Vercel.
    return [
      // OJO: /uge-ce a secas NO se proxea. El upstream resuelve su raíz con un
      // redirect de RSC (app/page.tsx -> /es) que sale como 307 y pierde la
      // cabecera Location al atravesar este rewrite: quedaba una respuesta HTTP
      // inválida que ningún rastreador puede seguir, cacheada 51 días en el edge.
      // Se resuelve con un 308 explícito en redirects() hacia /uge-ce/es.
      {
        source: "/uge-ce/:path*",
        destination: "https://traduccionesjuradas-uge.vercel.app/uge-ce/:path*",
      },
    ];
  },

  async redirects() {
    return [
      {
        source: "/:path*",
        has: [
          { type: "host", value: "www.traduccionesjuradas.net" },
          { type: "header", key: "x-forwarded-proto", value: "http" },
        ],
        destination: "https://www.traduccionesjuradas.net/:path*",
        permanent: true,
      },
      // La raíz del subsitio: 308 explícito en vez de dejar que el upstream
      // resuelva con un 307 que pierde el Location al cruzar el rewrite. Los
      // redirects se evalúan ANTES que los rewrites, así que /uge-ce nunca
      // llega a proxearse; /uge-ce/es y el resto sí, con su regla intacta.
      {
        source: "/uge-ce",
        destination: "/uge-ce/es",
        permanent: true,
      },
      // 404s reales del Coverage de GSC (10-ago-2026), origen investigado:
      // /es/checker es una URL de uge-ce ANTERIOR al basePath (hoy vive en
      // /uge-ce/es/checker); /fr no existe como hub pero Google prueba el
      // directorio padre de los posts /fr/* del sitemap — a la landing FR.
      {
        source: "/es/checker",
        destination: "/uge-ce/es/checker",
        permanent: true,
      },
      // Coverage GSC 17-nov-2026: más rutas uge-ce previas al basePath.
      { source: "/es", destination: "/uge-ce/es", permanent: true },
      { source: "/fr/checker", destination: "/uge-ce/fr/checker", permanent: true },
      { source: "/fr/beta", destination: "/uge-ce/fr/beta", permanent: true },
      { source: "/fr/chat", destination: "/uge-ce/fr/chat", permanent: true },
      { source: "/fr/faq", destination: "/uge-ce/fr/faq", permanent: true },
      { source: "/blog/documentos-nacionalidad-espanola", destination: "/blog/nacionalidad-espanola-documentos", permanent: true },
      {
        source: "/fr",
        destination: "/traduction-assermentee",
        permanent: true,
      },
      // ?modo=control era el atajo a la vista de control: ahora es la vista Tabla de
      // Pedidos. Next conserva los query params del origen, así que `modo=control`
      // viaja al destino: `missing vista` corta el bucle (el destino ya lleva vista).
      {
        source: "/zona-traductor",
        has: [{ type: "query", key: "modo", value: "control" }],
        missing: [{ type: "query", key: "vista" }],
        destination: "/zona-traductor?vista=tabla",
        permanent: false,
      },
      // Rutas de staff retiradas: los enlaces ya enviados en SMS/email siguen vivos.
      {
        source: "/zona-traductor/control",
        missing: [{ type: "query", key: "vista" }],
        destination: "/zona-traductor?vista=tabla",
        permanent: false,
      },
      {
        source: "/zona-traductor/control",
        has: [{ type: "query", key: "vista" }],
        destination: "/zona-traductor",
        permanent: false,
      },
      { source: "/zona-traductor/tablero", destination: "/zona-traductor/hoy", permanent: false },
      { source: "/zona-traductor/workspace/:reference", destination: "/zona-traductor/pedido/:reference", permanent: false },
      { source: "/zona-traductor/proyecto/:reference", destination: "/zona-traductor/pedido/:reference", permanent: false },
      // /admin/* de presupuestos y detalle de pedido: viven en la zona traductor.
      { source: "/admin/quotes", destination: "/zona-traductor/presupuestos", permanent: false },
      { source: "/admin/quotes/new", destination: "/zona-traductor/presupuesto", permanent: false },
      { source: "/admin/quotes/:id/editar", destination: "/zona-traductor/presupuestos/:id/editar", permanent: false },
      { source: "/admin/quotes/:id", destination: "/zona-traductor/presupuestos/:id", permanent: false },
      { source: "/admin/orders/:reference", destination: "/zona-traductor/pedido/:reference", permanent: false },
      {
        source: "/:path*",
        has: [{ type: "host", value: "traduccionesjuradas.net" }],
        destination: "https://www.traduccionesjuradas.net/:path*",
        permanent: true,
      },
      {
        source: "/:legacy((?!api/|_next/|blog/|traductor-jurado-frances(?:/)?$|traduccion-jurada-frances-malaga(?:/)?$).*(?:frances).*)",
        destination: "/traductor-jurado-frances",
        permanent: true,
      },
      // Trailing-slash redirect removed — skipTrailingSlashRedirect disabled,
      // Next.js now handles /page/ → /page automatically
      // Removed city pages → home
      { source: '/traductor-jurado/tenerife', destination: '/', permanent: true },
      { source: '/traductor-jurado/zaragoza', destination: '/', permanent: true },
      { source: '/traductor-jurado/figueres', destination: '/', permanent: true },
      { source: '/traductor-jurado/cartagena', destination: '/', permanent: true },
      { source: '/traductor-jurado/albacete', destination: '/', permanent: true },
      { source: '/traductor-jurado/pamplona', destination: '/', permanent: true },
      { source: '/traductor-jurado/denia', destination: '/', permanent: true },
      { source: '/traductor-jurado/altea', destination: '/', permanent: true },
      { source: '/traductor-jurado/gran-canaria', destination: '/', permanent: true },
      { source: '/traductor-jurado/puerto-de-la-cruz', destination: '/', permanent: true },
      { source: '/traductor-jurado/guadalajara', destination: '/', permanent: true },
      { source: '/traductor-jurado/palencia', destination: '/', permanent: true },
      { source: '/traductor-jurado/mataro', destination: '/', permanent: true },
      { source: '/traductor-jurado/santiago-de-compostela', destination: '/', permanent: true },
      { source: '/traductor-jurado/las-rozas', destination: '/', permanent: true },
      { source: '/traductor-jurado/getafe', destination: '/', permanent: true },
      { source: '/traductor-jurado/menorca', destination: '/', permanent: true },
      { source: '/traductor-jurado/calahorra', destination: '/', permanent: true },
      { source: '/traductor-jurado-japones', destination: '/', permanent: true },
      { source: '/traductor-jurado-japones/', destination: '/', permanent: true },
      // v2 Fase 1 (Bloque 1.4): el funnel viejo colapsa en la puerta.
      { source: '/start', destination: '/presupuesto-instantaneo', permanent: true },
      { source: '/upload', destination: '/presupuesto-instantaneo', permanent: true },
      { source: '/review', destination: '/presupuesto-instantaneo', permanent: true },
      { source: '/puerta', destination: '/presupuesto-instantaneo', permanent: true },
      {
        source: "/contacto/page/:page(\\d+)",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/inicio/:path*",
        destination: "/",
        permanent: true,
      },
      {
        source: "/agencia/:path*",
        destination: "/",
        permanent: true,
      },
      // La única categoría con destino temático propio, antes del comodín.
      {
        source: "/categoria-producto/mercantil",
        destination: "/documentos-oficiales/documentos-mercantiles",
        permanent: true,
      },
      // Al hub de documentos, NO a la home: Google trata el 301 masivo a "/"
      // como soft-404 y diluye el equity en vez de reforzar /documentos-oficiales.
      {
        source: "/categoria-producto/:path*",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      // Legacy catch-all redirects removed — handled by middleware.ts
      // with proper allowlist (LANGUAGE_PILLARS) to avoid blocking
      // valid language pages like /traductor-jurado-ingles, etc.
      // ===============================
      // VESTIGIOS WP / CRAWL NOISE
      // ===============================
      {
        source: "/palabra",
        destination: "/",
        permanent: true,
      },
      {
        source: "/mapa-del-sitio",
        destination: "/sitemap.xml",
        permanent: true,
      },
      // /feed y /feed/ → 410 (RSS de WordPress muerto): se gestiona en
      // middleware.ts (isFeed → gone()). No redirigir a "/" (era ruido de equity).
      {
        source: "/wp-admin/admin-ajax.php",
        destination: "/",
        permanent: true,
      },
      // ===============================
      // VESTIGIOS INTERNOS
      // ===============================
      {
        source: "/documentos",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      // Las específicas van ANTES del comodín: en Next.js gana la primera que casa.
      {
        source: "/documentos/traduccion-jurada-del-libro-de-familia",
        destination: "/documentos-oficiales/certificados-registro-civil",
        permanent: true,
      },
      {
        source: "/documentos/traduccion-jurada-de-certificado-de-seguridad-social",
        destination: "/documentos-oficiales/documentos-laborales",
        permanent: true,
      },
      // Al hub, NO a /documentos-oficiales/:path*: los slugs legacy de WP tienen
      // forma "traduccion-jurada-de-X" y jamás coinciden con los 9 hijos reales,
      // así que el passthrough mandaba todo slug desconocido a un 404 tras un 301.
      {
        source: "/documentos/:path*",
        destination: "/documentos-oficiales",
        permanent: true,
      },

      // ===============================
      // DOCUMENTOS (WordPress → Next)
      // ===============================
            {
        source: "/politica-de-envios",
        destination: "/proceso",
        permanent: true,
      },
      {
        source: "/traducciones-",
        destination: "/",
        permanent: true,
      },
      {
        source: "/shop/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/shop",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/ciudades-desde-donde-puedes-comprar-una-traduccion-jurada/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/category/idiomas/page/4/",
        destination: "/traductores-jurados",
        permanent: true,
      },
      {
        source: "/category/idiomas/page/4",
        destination: "/traductores-jurados",
        permanent: true,
      },
      {
        source: "/contacto/page/2/",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/contacto/page/2",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/contacto/page/4/",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/contacto/page/4",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/wp-content/uploads/2019/07/ORDEN-AEX-1971-2002.pdf",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/wp-content/uploads/2019/07/ORDEN-AEX-1971-2002.pdf/",
        destination: "/documentos-oficiales",
        permanent: true,
      },

      {
        source: "/traduccion-jurada-de-certificado-empadronamiento/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-certificado-empadronamiento",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-certificado-840/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-certificado-840",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-poder-notarial/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-registro-mercantil",
        destination: "/documentos-oficiales/documentos-mercantiles",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-registro-mercantil/",
        destination: "/documentos-oficiales/documentos-mercantiles",
        permanent: true,
      },
      // Sunset WP fase 2 — escritura-notarial (0 impr, unknown to Google, 0
      // referring) fusionada en documentos-juridicos (que ya cubre escrituras,
      // poderes, testamentos, capitulaciones). El slug se mantiene en
      // VALID_LEGACY_PATHS hasta verificar el 301 (trampa de orden del plan).
      {
        source: "/traduccion-jurada-de-escritura-notarial",
        destination: "/documentos-oficiales/documentos-juridicos",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-escritura-notarial/",
        destination: "/documentos-oficiales/documentos-juridicos",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-certificado-matrimonio/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-certificado-matrimonio",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-expediente-academico",
        destination: "/documentos-oficiales/documentos-academicos",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-expediente-academico/",
        destination: "/documentos-oficiales/documentos-academicos",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-del-libro-de-familia",
        destination: "/documentos-oficiales/certificados-registro-civil",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-del-libro-de-familia/",
        destination: "/documentos-oficiales/certificados-registro-civil",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-titulo-universitario",
        destination: "/documentos-oficiales/documentos-academicos",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-titulo-universitario/",
        destination: "/documentos-oficiales/documentos-academicos",
        permanent: true,
      },
      {
        source: "/traduccion-",
        destination: "/",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-certificado-pareja-de-hecho",
        destination: "/documentos-oficiales/certificados-registro-civil",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-certificado-pareja-de-hecho/",
        destination: "/documentos-oficiales/certificados-registro-civil",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-urgente",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-urgente/",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-licencia-de-conducir",
        destination: "/documentos-oficiales/documentos-laborales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-licencia-de-conducir/",
        destination: "/documentos-oficiales/documentos-laborales",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-de-poder-notarial",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/traducciones-",
        destination: "/",
        permanent: true,
      },
      {
        source: "/shop/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/shop",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      // ===============================
      // CATEGORÍAS WOOCOMMERCE
      // ===============================


      // ===============================
      // IDIOMAS ANTIGUOS (no son páginas de ciudad)
      // ===============================
      {
        source: "/traductor-jurado-griego",
        destination: "/traductores-jurados",
        permanent: true,
      },
      {
        source: "/traductor-jurado-griego/",
        destination: "/traductores-jurados",
        permanent: true,
      },
      {
        source: "/traductor-jurado-en-persa",
        destination: "/traductores-jurados",
        permanent: true,
      },
      {
        source: "/traduccion-jurada-certificado-de-nacimiento",
        destination: "/documentos-oficiales/certificado-de-nacimiento",
        permanent: true,
      },
      // Ciudades antiguas: /traductor-jurado-{ciudad} → gestionadas por middleware
      // (redirige a /traductor-jurado/{ciudad} si existe, o a / si no)

      // ===============================
      // OTRAS PÁGINAS ANTIGUAS
      // ===============================
      {
        source: "/inicio/",
        destination: "/",
        permanent: true,
      },
      {
        source: "/inicio",
        destination: "/",
        permanent: true,
      },
      {
        source: "/author/traducciones-juradas/",
        destination: "/",
        permanent: true,
      },
      {
        source: "/agencia/",
        destination: "/",
        permanent: true,
      },
      {
        source: "/agencia",
        destination: "/",
        permanent: true,
      },
      {
        source: "/envios/",
        destination: "/proceso",
        permanent: true,
      },
      {
        source: "/envios",
        destination: "/proceso",
        permanent: true,
      },
      {
        source: "/ciudades-desde-donde-puedes-comprar-una-traduccion-jurada/",
        destination: "/documentos-oficiales",
        permanent: true,
      },
      {
        source: "/precio-de-traduccion-jurada/",
        destination: "/precios-traduccion-jurada",
        permanent: true,
      },
      {
        source: "/precio-de-traduccion-jurada",
        destination: "/precios-traduccion-jurada",
        permanent: true,
      },
      {
        source: "/trabaja-con-nosotros/",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/trabaja-con-nosotros",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/aviso-legal-privacidad",
        destination: "/aviso-legal",
        permanent: true,
      },
      {
        source: "/category/idiomas/page/4/",
        destination: "/traductores-jurados",
        permanent: true,
      },
      {
        source: "/contacto/page/2/",
        destination: "/contacto",
        permanent: true,
      },
      {
        source: "/contacto/page/4/",
        destination: "/contacto",
        permanent: true,
      },

      // (ORDEN-AEX-1971-2002.pdf ya tiene su 301 → /documentos-oficiales más
      // arriba, con y sin barra; duplicado redundante eliminado)

      // ===============================
      // PRESUPUESTO
      // ===============================

      {
        source: "/presupuesto",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },
      {
        source: "/solicitar-presupuesto/",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },
      {
        source: "/solicitar-presupuesto",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },

      // ===============================
      // LEGAL
      // ===============================

      {
        source: "/politica-de-privacidad/",
        destination: "/privacidad",
        permanent: true,
      },
      {
        source: "/politica-de-privacidad",
        destination: "/privacidad",
        permanent: true,
      },
      {
        source: "/carrito",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },
      {
        source: "/carrito/",
        destination: "/presupuesto-instantaneo",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
