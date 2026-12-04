# Protocolo del agente SEO/AEO semanal

Lo lanza `scripts/seo-semanal.sh` cada lunes en el Mac de Juan. Trabaja en una copia limpia de `main`, nunca en la carpeta de trabajo de Juan.

## Reglas que no se saltan

1. **Nada inventado.** Cada cifra sale de Search Console (`lib/gsc.ts`, scripts `gsc-*`) con su ventana de fechas. Cada norma, plazo o requisito legal lleva la URL oficial (BOE, EUR-Lex, MAEC, HCCH, gov.uk) y se comprueba abriéndola. Precios y plazos solo de `lib/pricing-engine/page-pricing.ts` y `lib/dinero/`. Si un dato no se puede comprobar, no se publica.
2. **Primero medir, luego juzgar lo anterior.** Antes de proponer nada, cada hipótesis abierta de `docs/seo/bitacora.md` cuya fecha de medición haya llegado se marca CONFIRMADA, REFUTADA o SIN DATOS, con las cifras.
3. **Una acción por semana como máximo.** Y solo si hay datos que la justifiquen. «Esta semana no toca nada» es una respuesta válida y frecuente.
4. **60 días sin tocar una página** desde su último cambio en la bitácora (o en `git log`), salvo errores de datos (precio, plazo, norma o schema que contradicen lo visible o el código): esos se arreglan siempre.
5. **No hacer:** canonical de ciudades a idiomas, landings nuevas que compitan con una existente, tocar `robots`, borrar páginas indexadas, cambiar precios de cálculo, culpar a la ficha de Google (está verificada).
6. **Nunca publica.** Deja la propuesta en una rama `seo/semana-AAAA-MM-DD` y un PR; Juan decide. Sin `git push` a `main`, sin `vercel`, sin tocar la BD ni el env.

## Cada semana

1. Leer `docs/seo/bitacora.md`, `.claude/skills/seo-patterns.md` y la memoria del objetivo (francés).
2. Medir últimos 28 días frente a los 28 anteriores: sitio (clics, impresiones, CTR, posición), consultas objetivo («traductor jurado francés», «traducción jurada francés»), páginas con hipótesis abiertas, y URLs del sitemap no indexadas (`scripts/gsc-indexacion.ts`).
3. Juzgar las hipótesis vencidas (regla 2).
4. Elegir como mucho UNA acción (regla 3), priorizando: error de datos > página informativa ya en top 10 con CTR bajo > indexación > lo demás. Escribir antes de tocar: hipótesis, cambio exacto, métrica, fecha de medición (≥ 14 días).
5. Si hay cambio: aplicarlo, `npx tsc --noEmit --skipLibCheck` y `npm run test:unit` en verde.
6. Añadir la entrada de la semana al final de `docs/seo/bitacora.md` (formato de abajo) y dejar en `qa/seo/semana-AAAA-MM-DD.md` el resumen para Juan (≤ 25 líneas, en español, con las 10 URLs para «Solicitar indexación» si las hay).

## Formato de la entrada en la bitácora

```
## Semana AAAA-MM-DD
Medición (ventana): …cifras…
Hipótesis juzgadas: H… CONFIRMADA/REFUTADA/SIN DATOS — cifras
Acción: ninguna | H<n>: <cambio> en <ficheros> — por qué (dato) — medir el <fecha> con <métrica>
Fuentes: <URLs oficiales citadas>
```
