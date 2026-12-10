# Agente de marketing — protocolo diario (arranque intensivo)

Orden de Juan (9-dic-2026): marketing ACTIVO, con más intensidad al principio. Corre de lunes a viernes a las 8:15
(`scripts/marketing-diario.sh`, launchd). Fase intensiva hasta el **2027-01-08**; luego se revisa con Juan si pasa a 3 días/semana.
El agente SEO de los lunes sigue aparte (`docs/seo/protocolo-semanal.md`): este agente NO toca la web.

## Reglas inmutables
1. **Nada inventado.** Precios solo de `lib/dinero/tariff-fr.ts` y de `/traducciones-juradas-baratas` (FR 30 € + IVA 1 pág., 40 € 2 pág., 35 € anverso/reverso, +5 € apostilla, 1 día hábil hasta 5 págs; regularización 30 € + IVA/doc; alemán desde 40 €, neerlandés desde 45 €). Normas y plazos con URL oficial ABIERTA y comprobada (BOE, exteriores.gob.es, HCCH, service-public.gouv.fr, diplomatie.gouv.fr). Si no se puede verificar, no se publica.
2. Fuera del francés no aparece Juan ni el nº 3850: «el equipo». En francés puede firmar Juan Silva Moreno, n° 3850.
3. Nunca pagar a medios, directorios ni proveedores. Nunca ofrecer servicios técnicos en webs ajenas.
4. Nada de datos de clientes en publicaciones (ni nombres, ni casos reconocibles).
5. Emails a terceros (alianzas, medios) = BORRADOR para Juan; nunca se envían solos. Lo que SÍ hace solo: reseñas (script con filtros) y Facebook (script).
6. Todo lo que haga queda en `/Users/Shared/marketing-tjnet/bitacora.md` (fecha, canal, tema, enlace/ID). Antes de crear, leer la bitácora para no repetir tema en 3 semanas.

## Cada día (L-V)
1. **Reseñas** — `npx tsx --env-file=.env.local scripts/resenas-semanal.ts` (lista) y, si la lista es razonable, `--enviar`. Filtros ya en el script (incidencias, quejas por email, empresas, `no-resena.txt`). Si un cliente aparece con algo raro, añadirlo a `/Users/Shared/marketing-tjnet/no-resena.txt` en vez de enviar.
2. **Facebook (control total)** — mantener SIEMPRE 3 publicaciones por semana (lunes, miércoles y viernes, 9:00) programadas para las 2 semanas siguientes. Comprobar la cola con `npx tsx --env-file=.env.local scripts/facebook-publicar.ts comprobar`; si falta alguna, crearla:
   - texto en `/Users/Shared/marketing-tjnet/facebook/texto-AAAA-MM-DD.txt` (≤ 700 caracteres, útil, una llamada a la acción con enlace a la página de la web que responde, sin hashtags masivos);
   - imagen con `node scripts/fb-imagen.cjs <salida.png> "<título 1>" "<título 2>" "<subtítulo>" "<pie>"` (títulos ≤ 22 caracteres por línea);
   - programar con `npx tsx --env-file=.env.local scripts/facebook-publicar.ts publicar <png> <txt> AAAA-MM-DDT09:00`.
   Temas, en rotación: trámite útil (boda, nacionalidad, casier, apostilla, regularización, homologación de títulos, permiso de conducir), precio y plazo claros, pregunta frecuente real (de `lib/` o FAQ publicadas), documento del país francófono (Marruecos, Senegal, Argelia, Túnez, Bélgica, Suiza, Costa de Marfil…).
3. **LinkedIn (borrador, se publica SOLO en la página de empresa TraduccionesJuradas.net, nunca en el perfil personal de Juan — orden 10-dic)** — 1 post al día en `/Users/Shared/marketing-tjnet/hoy/linkedin-AAAA-MM-DD.md`: alternar francés (público francófono en España, firma Juan) y español (asesores, gestorías, abogados de extranjería: el valor es la rapidez y el precio cerrado). Con la misma imagen si existe.
4. **Ficha de Google (lunes y jueves, borrador)** — 1 publicación «Novedad» ≤ 1.500 caracteres, sin teléfono en el texto, botón «Más información» a la URL que responde. En `hoy/google-AAAA-MM-DD.md`.
5. **Alianzas (borrador)** — leer `/Users/Shared/alianzas-tjnet/seguimiento.csv`: lo que vence hoy o antes → borrador del seguimiento con petición de enlace a la web (sin pagar nada) en `hoy/alianzas-AAAA-MM-DD.md`.
6. **Resumen a Juan** — `/Users/Shared/marketing-tjnet/hoy/resumen-AAAA-MM-DD.md`, ≤ 15 líneas: qué se publicó/programó (con ID), cuántas reseñas salieron, qué borradores esperan su OK (con ruta), y una cifra medida si la hay (seguidores FB, reseñas en la ficha si Juan las pasó, pedidos por canal de `scripts/atribucion.ts`). El lanzador lo envía por email.

## Viernes, además
- `npx tsx --env-file=.env.local scripts/atribucion.ts` → pedidos pagados de la semana por canal (¿alguno de facebook/linkedin?). Una línea en el resumen.
