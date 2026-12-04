# Bitácora SEO/AEO

Cada cambio de SEO queda aquí con su hipótesis y la fecha en que se mide. El agente semanal (`docs/seo/protocolo-semanal.md`) juzga las vencidas antes de proponer nada.

## Semana 2026-12-04 (punto de partida)
Medición (GSC 3-nov → 1-dic): sitio 138 clics, 24.204 impr, CTR 0,57 %, pos 34,8. «traductor jurado» + francés: pos 46,3 (31-oct: ~56), 484 impr, 0 clics. /traductor-jurado-frances pos 51. /traductor-jurado/malaga 237 impr pos 37,5. Portada 1.908 impr pos 53. Páginas informativas en top 10: boda pos 7, Marruecos 7,0, casier 7,8, Senegal 5,6. Marca casi nula («hbtj» 5 impr en 90 d).

- **H1 (21-nov, 64a1c8e2): las ciudades enlazan a la landing de francés y Google deja de alternar URL.** Desde el 19-nov la landing FR tiene 407 impr genéricas y las ciudades 70 (antes 48 frente a 276). Medir el 2027-01-04: si las ciudades pasan del 25 % de las impresiones genéricas FR, quitar «· Consulado de Francia» del title de Madrid y Barcelona y el `name` FR del schema de ciudad.
- **H2 (4-dic, 0f712403): landing FR orientada a «traducción jurada francés»** (title «desde 30 € + IVA», H1, respuesta directa con precio y plazo) **y enlaces contextuales desde blog Marruecos/Argelia/Túnez.** Medir el 2026-12-18 (pos < 40 en «traductor jurado francés» y «traduccion jurada frances») y el 2027-01-04 (CTR ≥ 1 %). No tocar la landing antes del 2027-02-02.
- **H3 (4-dic, 8f7e762e): error de datos corregido** (schema Product FR decía 2 págs. 60 € y 3 págs. 90 €; llms.txt con recargo del 40 % y alemán 40 €). Medir: Rich Results Test sin avisos; las IA citan 30/35 €.

Diagnóstico de fondo: lo comercial se queda en pos 37-50 por autoridad del dominio, no por la página. La palanca es externa (enlaces y menciones con nombre y nº 3850): tarea de Juan, no del agente.
Siguiente candidata: citas textuales con enlace a BOE/EUR-Lex en los posts FR que ya están en página 1 (boda, casier, documentos-franceses-espana).

## Semana 2026-12-04 (primera pasada del agente, prueba)
Medición (GSC 4-nov → 1-dic frente a 7-oct → 3-nov): sitio 136 clics (82), 23.336 impr (14.806), CTR 0,58 % (0,55 %), pos 34,8 (29,1). «traductor jurado francés» 68 impr pos 43,1 (22, 57,7); «traductor jurado frances» 60 impr pos 34,7 (41, 47,0); «traducción jurada francés» 42 impr pos 39,8 (19, 54,5); «traduccion jurada frances» 89 impr pos 43,5 (31, 58,1); 0 clics en las cuatro. Landing FR 1 clic, 535 impr, pos 49,6. Indexación: 129/130 del sitemap; falta /blog/traduccion-jurada-online-es-legal (nunca rastreada).
Hipótesis juzgadas: ninguna vencida. Lectura intermedia H1: desde el 19-nov las ciudades llevan el 18 % de las impresiones FR (79/434), antes el 76 %.
Acción: ninguna (la landing y el schema cambiaron hoy; otro cambio no se mediría por separado). Pendiente de Juan: Rich Results Test de /traductor-jurado-frances.
H3 medida 2026-12-04 (Juan, Rich Results Test): rastreo e indexación correctos, «ningún elemento» detectado (Google no pinta resultado especial para estos tipos); los 8 JSON-LD (ProfessionalService, WebSite, Person, BreadcrumbList, WebPage, FAQPage, Service, Product 30/35 €) parsean sin errores. H3 CONFIRMADA en lo verificable: sin datos contradictorios.
