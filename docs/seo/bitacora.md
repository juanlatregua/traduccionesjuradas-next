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

## Línea base IA 2026-12-09
Método: WebSearch (aproximación a lo que citan motores con búsqueda; no son las respuestas reales de ChatGPT/Perplexity/Gemini). Modo standard primero: solo devolvió PDFs académicos/oficiales y Translayte, sin ninguna web de proveedor español, y por pobre se repitieron las 12 en modo extended (la tabla usa extended). Posición = orden en la lista de resultados (1-10).

| Consulta | ¿tj.net? | URL / posición |
|---|---|---|
| traductor jurado francés Málaga | SÍ | /traduccion-jurada-frances-malaga, 7/9; el resumen IA cita «nº 3850, desde 30 € + IVA, 1 día hábil» |
| traducción jurada francés español precio | SÍ | portada `/` (title «10 idiomas»), 7/10 |
| cuánto cuesta una traducción jurada | NO | |
| traductor jurado online España | NO | |
| traducción jurada antecedentes penales franceses | SÍ | /blog/traduccion-jurada-antecedentes-penales 7/10 y /blog/casier-judiciaire-frances-traduccion 10/10 |
| casier judiciaire traduction assermentée Espagne | NO | |
| traducteur assermenté espagnol Málaga | NO | |
| traducción jurada documentos marroquíes | SÍ | /blog/documentos-marroquies-guia-completa 5/9 y /documentos-oficiales/documentos-juridicos 6/9 |
| traducción jurada barata | NO | /traducciones-juradas-baratas no sale |
| sworn translator Spain French | NO | |
| boda en España documentos franceses | NO | (en GSC el post de boda está en pos 7; aquí dominan exteriores.gob.es y bodas.net) |
| traductor jurado Lleida | NO | 9 resultados, todos agencias con página de ciudad |

Aparecemos en 4/12 (standard: 0/12). Las 4 son consultas con página propia que coincide casi literal con la query.

Dominios que más salen (extended): traductor-jurado.org (precio FR, cuánto, barata, antecedentes), altalingua.es (barata, online, casier a 18 €), elbatrad.com (Málaga FR, traducteur Málaga, Lleida, sworn FR); en standard domina translayte.com (8/12) con páginas por país/documento y versión .md. Siguen ibidemgroup.com, cronoshare.com, linguafranca.es (Málaga ×2), tarifasdetraduccion.es.

Lo que ofrecen y nosotros no (o no en la forma que se cita):
- Tablas de precios con año en el título («Precios y tarifas de Traducción Jurada [2026]», «Tarifas 2026») para «cuánto cuesta» / «barata»: no tenemos una página genérica de precios por tipo de documento; sí nuestro 30/35 €, que es el dato más barato y concreto del lote salvo el gancho de 18 €.
- Una página de ciudad por consulta local (Lleida: 9 agencias con URL propia). Nuestro cartel de 50 ciudades no se ve para Lleida; verificar si existe antes de crear nada.
- Plazo y precio en el title/snippet para consultas en francés: ninguna página FR nuestra sale para «casier» ni «traducteur assermenté Málaga»; los competidores franceses (9h05, altalingua FR, elbatrad FR) tienen página FR por documento/ciudad.
- Lo que sí tenemos y ellos no: nº 3850 + MAEC nominal, firma comprobable en valide.redsara.es, 30 € + IVA con 1 día hábil.

llms.txt (https://www.traduccionesjuradas.net/llms.txt): responde 200 text/plain. Contiene «30 € + IVA el documento de 1 página y 35 € + IVA el de 2 páginas (apostilla +5 €)», «0,08 €/palabra» y «1 día hábil hasta 5 páginas», con nº 3850 y enlace MAEC. Coherente con H3.

Observaciones: (1) en Málaga el buscador devuelve /traduccion-jurada-frances-malaga y GSC mostraba /traductor-jurado/malaga: dos URLs para la misma intención (canibalización, ya anotada). (2) La portada, no la landing /traductor-jurado-frances, es lo que sale para «precio». Dentro de la ventana de no tocar la landing (hasta 2027-02-02).

Acciones de más palanca (no ejecutadas):
1. Casier/«traducteur assermenté» en francés: dos consultas FR sin presencia. Optimizar (no crear) /traduction-assermentee y el post casier con title FR «traduction assermentée … dès 30 € HT, livraison 24 h, n° 3850» y respuesta directa en las 2 primeras líneas; comprobar antes en gsc-cannibalization.mjs. Mide: aparición en «casier judiciaire traduction assermentée Espagne».
2. Página/sección de precios citable («Precio de la traducción jurada 2026») con tabla documento → precio → plazo y fuente propia, apuntando a «cuánto cuesta» y «barata»; evaluar si /traducciones-juradas-baratas (no sale) se refuerza con la tabla en vez de crear otra URL. Mide: aparición en esas 2 consultas y cita del 30/35 €.
Repetir esta línea base el 2027-01-04 con las mismas 12 consultas.

## Semana 2026-12-09
Medición (GSC 9-nov → 6-dic frente a 12-oct → 8-nov): sitio 136 clics (87), 24.048 impr (16.528), CTR 0,57 % (0,53 %), pos 34,8 (30,9). «traductor jurado francés» 71 impr pos 35,5 (34, 59,3); «traductor jurado frances» 57 impr pos 32,6 (51, 46,3); «traducción jurada francés» 43 impr pos 36,0 (24, 57,0); «traduccion jurada frances» 90 impr pos 40,6 (45, 59,9); 0 clics en las cuatro. Landing FR 0 clics, 644 impr, pos 48,2 (1, 332, 46,1). Marca: «hbtj» 2 impr. Indexación (inspección 9-dic): SIN DATOS. La API de inspección solo respondió en 12 de 131 URLs (las 12 indexadas); las otras 119 agotaron el tiempo (20 s por URL) en dos intentos. Último dato completo: 129/130 el 4-dic.
Páginas (rastreo de las 131 URLs del sitemap de producción, 9-dic): 106 titles > 60 caracteres (68 aun sin el sufijo de marca; peores: documentos-mercantiles 133, documentos-laborales 128, blog/documentos-franceses-espana 117) y 114 descriptions > 155 (las 34 ciudades, 209-270). 131/131 con un solo H1, canónica propia y description; 0 duplicados. JSON-LD: portada y 33 ciudades sin horario ni `geo`; Málaga sin `geo`; ningún `aggregateRating` (correcto). Canibalización (28 d): 70 de 182 consultas con ≥ 30 impr tienen su URL principal por debajo del 80 % (47 % de las impresiones); tema «Málaga» 771 impr y 0 clics: portada 48 %, /traductor-jurado/malaga 25 %, /traduccion-jurada-frances-malaga 21 %. `gsc-cannibalization.mjs` (90 d): consultas compartidas en estatutos↔mercantiles y sentencia↔jurídicos; ninguna en antecedentes, permiso y seguridad social. Dictamen de competencia: `qa/seo/auditoria-2026-12/dictamen.md`, de hoy.
Hipótesis juzgadas: ninguna vencida. Lecturas intermedias: H1, del 19-nov al 6-dic las ciudades llevan el 12 % de las impresiones genéricas de francés (76 de 613) y la landing el 77 %; del 4 al 7-dic, 7 % (11 de 154). El 31 % del dictamen es la ventana de 28 días entera, que incluye los días anteriores al enlace. H2, las cifras de arriba son casi todas anteriores al cambio del 4-dic: no se juzga hasta el 18-dic.
Acción: H4 (error de datos): el precio de francés→español decía «30 € + IVA por página» en 18 frases y «35 € el de 2 páginas» en llms.txt; el código cobra 30 € el documento de 1 página y 40 € el de 2 (y 40 € el casier de 3 o más), +5 € la apostilla. Corregido en `public/llms.txt`, `app/traductor-jurado/[ciudad]/page.tsx` (description de las 34 ciudades), `src/data/ciudades.ts` (Málaga, que además daba alemán por página, retirado el 17-nov), `app/documentos-oficiales/{certificado-de-matrimonio,certificado-de-nacimiento,documentos-academicos}/page.tsx`, `app/traduccion-jurada-online/page.tsx`, `app/sworn-translation/page.tsx` y los posts casier, Marruecos, Argelia, Túnez, nacionalidad-espanola-para-franceses y tramites-espana-por-pais-origen. Solo cambia la frase del precio: ni titles, ni H1, ni enlaces (el enlace de H2 en Marruecos/Argelia/Túnez sigue igual), ni la landing FR. Medir el 2026-12-23: en producción ninguna página dice «por página» para el francés y llms.txt dice 40 €; el 2027-01-04, al repetir la línea base IA, que las respuestas citen 30/40 €.
Sin tocar, para Juan (no se pueden comprobar con el código): /regularizacion-2026/marruecos dice «30 € + IVA por página» y más abajo «25 € por documento»; /documentos-oficiales/documentos-academicos «25–35 € por página»; /traduccion-jurada-antecedentes-penales «desde 42 €» sin decir que lleva IVA; /sworn-translation alemán «from €40» frente a «desde 35 €» en el resto; neerlandés «desde 40 € + IVA» en la landing y «desde 50 €» en el blog y llms.txt.
Siguiente candidata: acortar titles y descriptions de las páginas comerciales con impresiones (acción 8 del dictamen) o horario y `geo` en el schema (acción 10, falta el horario real).
Fuentes: `lib/pricing-engine/page-pricing.ts` y `lib/dinero/tariff-fr.ts` (precios). Ninguna norma citada esta semana.
