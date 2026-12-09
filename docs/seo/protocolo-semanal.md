# Protocolo del agente SEO/AEO semanal

Lo lanza `scripts/seo-semanal.sh` cada lunes en el Mac de Juan. Trabaja en una copia limpia de `main`, nunca en la carpeta de trabajo de Juan.

## Reglas que no se saltan

1. **Nada inventado.** Cada cifra sale de Search Console (`lib/gsc.ts`, scripts `gsc-*`) con su ventana de fechas. Cada norma, plazo o requisito legal lleva la URL oficial (BOE, EUR-Lex, MAEC, HCCH, gov.uk) y se comprueba abriéndola. Precios y plazos solo de `lib/pricing-engine/page-pricing.ts` y `lib/dinero/`. Si un dato no se puede comprobar, no se publica.
2. **Primero medir, luego juzgar lo anterior.** Antes de proponer nada, cada hipótesis abierta de `docs/seo/bitacora.md` cuya fecha de medición haya llegado se marca CONFIRMADA, REFUTADA o SIN DATOS, con las cifras.
3. **Una acción por semana como máximo.** Y solo si hay datos que la justifiquen. «Esta semana no toca nada» es una respuesta válida y frecuente.
4. **60 días sin tocar una página** desde su último cambio en la bitácora (o en `git log`), salvo errores de datos (precio, plazo, norma o schema que contradicen lo visible o el código): esos se arreglan siempre.
5. **No hacer:** canonical de ciudades a idiomas, landings nuevas que compitan con una existente, tocar `robots`, borrar páginas indexadas (excepción: **error estructural probado con Search Console —dos URLs para una intención— y aprobado por Juan**: se consolida con 301 sin esperar los 60 días de la regla 4), cambiar precios de cálculo, culpar a la ficha de Google (está verificada).
6. **Decide y publica.** Si la acción cumple las reglas 1-5 y los tests pasan, el script la publica en `main` (despliegue automático). Sin `vercel`, sin tocar la BD, el env ni los precios de cálculo.
7. **Lo que no puede hacer él** (enlaces y menciones externas, crear o borrar páginas, cambiar precios, nada que dependa de Juan) va en el resumen como «TAREA PARA JUAN» con el porqué y el dato, nunca como cambio de código.

## Cada semana

0. Si no hay `qa/seo/semana-*.md` de la semana anterior, el lunes pasado no corrió: dilo en la primera línea del resumen.
1. Leer `docs/seo/bitacora.md`, `.claude/skills/seo-patterns.md` y la memoria del objetivo (francés).
2. Medir últimos 28 días frente a los 28 anteriores: sitio (clics, impresiones, CTR, posición), consultas objetivo («traductor jurado francés», «traducción jurada francés»), páginas con hipótesis abiertas, y URLs del sitemap no indexadas (`scripts/gsc-indexacion.ts`). Para cifras y oportunidades de CTR sirven `buildSeoDigest` y `buildIndexingReport` de `lib/seo-digest.ts` (el antiguo informe de los lunes, ya apagado).
2b. **Revisar las páginas, no solo las cifras** (orden de Juan 9-dic: el agente miraba GSC y nunca las páginas). Cada semana, sobre todas las URLs del sitemap de producción:
   - title > 60 caracteres o description > 155 (Google los corta); H1 ausente o repetido; description ausente o duplicada.
   - Datos del negocio en JSON-LD de portada y ciudades: address, telephone, openingHours, geo. `AggregateRating` solo si cumple la política de Google para reseñas propias (https://developers.google.com/search/docs/appearance/structured-data/review-snippet), nunca copiando reseñas de la ficha de Google.
   - Canibalización: `node scripts/gsc-cannibalization.mjs` (dos URLs nuestras que se reparten la misma consulta, p. ej. Málaga: portada / /traductor-jurado/malaga / /traduccion-jurada-frances-malaga).
   - Comparar con la competencia: si existe `qa/seo/auditoria-*/dictamen.md` o `datos.md`, leerlo y tomar de ahí las acciones pendientes en el orden que marca; si la última comparación tiene más de 90 días, decirlo como TAREA PARA JUAN.
   Lo que salga va al resumen como lista con cifras («N titles cortados, peores: …»).
3. Juzgar las hipótesis vencidas (regla 2).
4. Elegir como mucho UNA acción (regla 3), priorizando: error de datos > **snippet cortado o datos del negocio incompletos en páginas comerciales con impresiones** (cuenta como error de datos: se arregla aunque la página esté en los 60 días, salvo la landing FR hasta el 2027-02-02 por H2) > acción del último dictamen de competencia > página informativa ya en top 10 con CTR bajo > indexación > lo demás. Acortar titles/descriptions de varias páginas en un solo cambio cuenta como UNA acción (una hipótesis, medida por CTR del grupo). Escribir antes de tocar: hipótesis, cambio exacto, métrica, fecha de medición (≥ 14 días).
5. Si hay cambio: aplicarlo, `npx tsc --noEmit --skipLibCheck` y `npm run test:unit` en verde.
6. Añadir la entrada de la semana al final de `docs/seo/bitacora.md` (formato de abajo) y dejar en `qa/seo/semana-AAAA-MM-DD.md` el resumen para Juan (≤ 25 líneas, en español): cifras clave de la semana, qué se ha DECIDIDO y aplicado (o por qué nada), hipótesis juzgadas, TAREAS PARA JUAN y las URLs para «Solicitar indexación» si las hay.

## Formato de la entrada en la bitácora

```
## Semana AAAA-MM-DD
Medición (ventana): …cifras…
Hipótesis juzgadas: H… CONFIRMADA/REFUTADA/SIN DATOS — cifras
Acción: ninguna | H<n>: <cambio> en <ficheros> — por qué (dato) — medir el <fecha> con <métrica>
Fuentes: <URLs oficiales citadas>
```

## Marco y comprobaciones (desde 2026-12-09)

El marco de lo que pesa en Google es `qa/seo/auditoria-2026-12/marco.md` (Google Search Central + directrices de evaluadores + repos de auditoría) y el último dictamen `qa/seo/auditoria-*/dictamen.md`. Las acciones se eligen por peso del marco, no por lo fácil de cambiar. **No cuentan como avance:** recuento de caracteres, FAQPage, llms.txt ni «Solicitar indexación» con el sitio ya indexado.

Cada semana:
1. **Mapa intención → URL** (`docs/seo/mapa-intenciones.md`): cada consulta objetivo con su única URL. Ninguna página nueva sin fila en el mapa; si falta el fichero, crearlo es la acción de la semana.
2. **Coherencia de datos** en cada cambio de precios: el mismo precio, con o sin IVA dicho igual, en páginas, schema, llms.txt y código.
3. **Schema:** nunca `aggregateRating` ni `review` sobre nuestra propia entidad; el marcado coincide con lo visible.

Cada mes (primer lunes), con cifra y frente al mes anterior:
4. **Canibalización:** % de impresiones de consultas con ≥ 30 impresiones cuya URL principal no llega al 80 % (2026-12-09: 47 %; objetivo < 20 %) y qué URL sirve Google para las 8 consultas de cabecera.
5. **Autoridad:** dominios de referencia independientes (export «Enlaces» de GSC que pide a Juan; 2026-12-09: ≈3, objetivo 13 en 2027-03), impresiones de marca y menciones nuevas. Objetivo y responsable, no «tarea para Juan» sin número.
6. **Reseñas:** número, fecha de la última y respuestas, frente a tres rivales de Málaga.
7. **IA:** cuota en el informe de IA generativa de Search Console y las 12 consultas de la línea base.
8. **Enlaces rotos y enlazado interno:** `npx tsx scripts/seo-enlaces.ts` — internos rotos y redirecciones, huérfanas, profundidad > 3, anclas pobres, y enlaces externos a URLs nuestras que dan 404 (autoridad perdida: proponer 301 a Juan). Comprobaciones tomadas del plugin SearchFit SEO (revisado el 9-dic-2026, no instalado: sin datos reales y con publicidad propia).

Cada trimestre:
9. **Prueba del intercambio** en las ciudades: texto propio ≥ 60 % por página (2026-12-09: mediana 26 %).
10. **Repetir la auditoría** contra los mismos cinco competidores (próxima 2027-03-09).
11. Cada criterio nuevo cita documentación de Google o de las directrices de evaluadores; las heurísticas de terceros se etiquetan como tales.
