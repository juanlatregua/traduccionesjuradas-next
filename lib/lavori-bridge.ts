// Puente motor→tablón (Fase 1, carril alemán). Contrato:
// research/contrato-fase1-solicitudes-2026-08-10.md (repo lavori).
// Un pedido PAGADO cuya lengua tiene candidatos en lavori NO se auto-asigna a un
// colaborador de tj.net: se envía como solicitud dirigida al tablón (el traductor
// ve el documento antes de aceptar; el aviso le llega desde hola@lavori.es).
// Regla madre: en el payload no viaja PII del cliente — la descripción se
// construye aquí a partir de tipo/volumen, nunca del título del pedido.

const LAVORI_ENDPOINT =
  process.env.LAVORI_BRIDGE_URL || "https://lavori.es/api/motor/solicitudes";

// Tope de un POST en Vercel: 4,5 MB (medido contra lavori prod 15-ago-2026:
// 4.403.150 bytes pasan, 4.505.550 dan 413 de PLATAFORMA, sin que el handler
// llegue a ejecutarse). Sigue vigente para lo que nos llega de lavori en base64
// por /api/lavori/eventos (entregas, facturas).
export const SOBRE_MAX_RAW_BYTES = 3_000_000;

// Documentos del motor → lavori: desde el 25-ago-2026 viajan POR URL (adenda al
// contrato de Fase 1), no en base64 dentro del POST. Incidente 26_3BBE08: seis
// certificados escaneados (12,8 MB) tumbaron el puente antes de salir; orden de
// Juan: "no puede haber errores de este tipo, los documentos son siempre
// grandes". lavori descarga cada URL server-side y la sube a SU sobre; la URL
// no se persiste allí. Topes de lavori desde su fase 1 de ficheros grandes
// (bf60d2a, 24-sep-2026): 500 MB por documento, 3 GB por encargo, 300 documentos;
// por encima de 20 docs o 60 MB responde 202 «recibiendo» y copia en segundo plano.
export const SOBRE_MAX_FILE_BYTES = 500 * 1024 * 1024;
export const SOBRE_MAX_TOTAL_BYTES = 3 * 1024 * 1024 * 1024;
export const SOBRE_MAX_DOCS = 300;

// Candidatos por lengua (ids de miembro en lavori). v1: alemán → Morton
// (decisión de Juan 10-ago-2026: "cuando llega algo de alemán va directamente a
// Morton pasando por lavori"). Ampliar aquí cuando se abran más carriles.
export const LAVORI_CANDIDATES: Record<string, string[]> = {
  de: ["ngus1uku6x5uw2pqbmflpbbt"], // Morton Sebastian Peter Münster (DE>ES / ES>DE, jurado MAEC)
  // Candidato ÚNICO a propósito: el anti-carrera de lavori da el encargo al
  // primero que acepta, y la preferencia de Juan (11-ago) es Olaf por tarifa.
  // Plan B tras el cron de 24 h (manual, en este orden): Joaquín G. Moya (de
  // vacaciones hasta sept) u otro SV del padrón que complete ficha; Anna Julia
  // Fredriksson (fcsm3y8xbbgepw42nkfjjhlf) LA ÚLTIMA — tarifa alta, decisión Juan.
  sv: ["11liibyp9v5840itb6mth3r9"], // Olaf Medina-Montoya Hellgren (SV, jurado)
  // Carriles 12-ago-2026 (decisión Juan: "Rumano prioridad Maria, Inglés
  // prioridad Vanessa"). Candidata ÚNICA como en el sueco (anti-carrera);
  // reservas siempre a mano. ⚠ `en` aquí saca el inglés pagado de la
  // auto-asignación en silencio a Juan Amor (mismo movimiento que hizo `de`).
  ro: ["8npqw6hd5vavn4maio2173lq"], // Maria Murariu Ursu (T-IJ 11058, RO>ES/ES>RO)
  en: ["43dwlkzsr6lsltpwcj32m88s"], // Vanessa Bech (T-IJ 8272, EN>ES/ES>EN)
  // Carril 13-ago-2026 (reparto Juan). ⚠ Igual que `de`/`en`: saca el portugués
  // PAGADO de la auto-asignación a Juan Amor. DOS candidatos (decisión Juan
  // 13-ago tarde: que coticen ambos y compara; en LEADS la última cifra pisa la
  // anterior en LavoriPriceRequest — las dos llegan por email y decide Juan).
  // Ninguno con papel único aún ni Collaborator en tj.net → "mapear" al aceptar.
  // Carril 31-ago-2026 (decisión Juan): el portugués VA A JUAN AMOR. Francisco
  // Carballo fuera del carril — tarda demasiado en cotizar (orden literal: "no
  // le mandes a Francisco cosas de portugués, tarda mucho"). María García
  // Garmendia también fuera al fijarse destino único. Historia: 13-ago eran
  // Francisco + María cotizando en paralelo.
  // Carril 19-sep-2026 (orden de Juan: "ellas dos ponlas en prioritario de pt
  // porque son activas"). Cristina y María Carmen cotizan y aceptan de verdad
  // (26_94B23C y 26_B39FE1, las dos con encargo aceptado en lavori); Juan Amor
  // se queda LAST como respaldo — nunca ha entrado en lavori, solo le llega el
  // email, así que applyLiveFallback lo aparta y el envío va a ellas. Antes esto
  // pasaba igual pero por accidente: el carril decía Juan Amor y la autoelección
  // de la cartera viva las escogía sin que nadie lo hubiera decidido.
  // 21-sep-2026: la solicitud de precio PT de la puerta va por el carril
  // DIRECTO (solo las dos, ver LAVORI_DIRECT). Esta lista manda en los pedidos
  // pagados (a las tres a la vez; Juan Amor solo si está de alta en lavori, si
  // no applyLiveFallback lo aparta) y en las solicitudes no directas. La
  // reapertura a 6 h NO la usa: va a pickLavoriAuto sobre la cartera viva
  // menos las directas (hoy, en la práctica, solo Juan Amor si tiene canal).
  pt: [
    // Cristina Aguilera Viladés (nhucqnd3q4znddxhe8qs5c51) FUERA del carril desde el
    // 1-dic-2026 (Juan: precios desorbitados); a mano sí.
    "0wd9lw0tiqgirkwfdd2rym30", // Joaquina Adelaide Sittima Tapiço (Valtima, T-IJ 2710)
    "9qsj4zctvn19gd3165d09po1", // Emilio Valiño del Río (T-IJ 2849)
    // Juan Amor FUERA del carril PT (1-dic-2026): a él solo le escribe Juan; lavori
    // le avisaría por email. Se le mete a mano y sin aviso desde lavori.
    // María Carmen Lencastre (1h8tul4zycnayru8bsi1tmu4) FUERA del carril desde el
    // 8-oct-2026: ver LAVORI_NO_AVISAR.
  ],
  // Carril 14-ago-2026 (demanda GSC: mayor familia sin marca del site).
  // MULTI-CANDIDATO por orden de Juan (14-ago tarde: las 2 altas de la ola NL
  // entran al carril) — cotizan y Juan compara; en pedidos pagados dirigidos,
  // la primera que acepta se lo lleva. DOS dobles-credenciales (Dolores y
  // Daniela: MAEC+Wbtv) → cualquier documento con destino Países Bajos queda
  // cubierto. Reservas a mano: Violette Oudkerk (T-IJ 2065,
  // flzteuv5vv4xoac1siivkrep) y Conchita Siedenburg (T-IJ 2696,
  // 7mr5fqd974h56855ewum2cgh). ⚠ EXCLUSIÓN CONSCIENTE (orden Juan 14-ago):
  // Inge Luken NO entra — no emite facturas y rompe factura_subida→Expense.
  // Daniela hace también EN>ES (solo hacia español) — NO añadida al carril en
  // (prioridad Vanessa, decisión Juan 12-ago) sin nueva orden.
  nl: [
    "s2vn1450z5rud0s03shffui3", // María Dolores Álvarez Estévez (T-IJ 11466 + Wbtv 40785)
    "a2x1faeg08r1tiz4gt1d6hfv", // Daniela Cleintuar (T-IJ 11401 + Wbtv 40451, tb. intérprete)
    "vo686ldt55z9yjd7dxrvl7gs", // Maaike Leen Lootens (T-IJ 3684)
    "fiekx289i4ryrul7r8dx02le", // Roland Bakker (T-IJ 245, veterano; alta 14-ago, ficha completa)
  ],
  // Carril 13-ago-2026 (caso hermanas Brich, solteria AR>ES URGENTE 14-ago).
  // Los TRES jurados AR operativos del tablón: a volumen pequeño, tres avisos
  // maximizan que alguien lo coja hoy; las cifras llegan a Juan y decide por
  // precio+plazo. Ninguno con papel único firmado (casilla al abrir docs).
  // Julud (equipo de Marta) sin cuenta aún. No confundir Marta López con
  // Marta Riosalido (danés). Badri NO vale para jurada (no es jurado).
  ar: [
    "g45tpqggq16yn8q4r9ww2m5c", // Marta López (AR>ES / ES>AR, jurada)
    "1f0j9vhune01xff5x3l1gi31", // Manuel Carmelo Feria García (T-IJ 850)
    "1s6cygiljkcwkkzebrfewloj", // María Belén Roncero Moreno
  ],
  // Carril 21-ago-2026 (orden Juan "sí" a abrir el italiano). Padrón IT del
  // tablón consultado en la BD de lavori ese día: SOLO dos jurados de italiano.
  // Juan Amor (T-IJ 132, email sí, nunca ha entrado; pase de 7 días el 21-ago)
  // es el único con canal real → candidato del carril. María García Garmendia
  // (IT+PT, ya en `pt`) NO entra por defecto: sin email ni push, "buzón vacío"
  // (lección 15-ago). Sigue en la cartera para elegirla a mano.
  it: ["rk1x2kq63rm6ba6mco7c6u2k"], // Juan Amor Fernández (T-IJ 132; IT>ES / ES>IT)
  // Carril 21-ago-2026 (orden Juan: "solo en IT de momento y cat"): catalán
  // también a Juan Amor (CA>ES / ES>CA jurado). NO en pt/de/en (EN = Vanessa,
  // DE = Morton; decisión explícita de Juan ese día).
  ca: ["rk1x2kq63rm6ba6mco7c6u2k"], // Juan Amor Fernández (T-IJ 132; CA>ES / ES>CA)
};

// LENGUAS DE LA CASA: las que el FUNNEL AUTOMÁTICO no manda NUNCA a lavori
// porque las jura la casa. Hasta el 16-sep-2026 esto solo estaba escrito como
// ausencia (sin carril fijo en LAVORI_CANDIDATES) y como comentario — y se
// escapaba: lavoriManualRoute cae a filtrar la CARTERA VIVA por lengua, donde sí
// hay jurados de francés, así que la puerta auto-envió a lavori el FR>ES de
// Miguel Ángel Cascales (LEAD-0B0C46A29D, 10-sep, cotizado en 48 €) y los 7
// extractos de Mme Devaulx (LEAD-C4699A93B1, 16-sep, ~669 €). Orden de Juan:
// «el funnel de francés solo a mí». Una lengua aquí NO se puede auto-enviar;
// elegir a un jurado de lavori A MANO desde el builder sigue permitido.
export const CASA_LANGS: Record<string, { nombre: string; collaboratorEmail: string; maec: string }> = {
  fr: { nombre: "Juan Silva Moreno", collaboratorEmail: "juansilva@traduccionesjuradas.net", maec: "3850" },
};

/** ¿Esta lengua la jura la casa (y por tanto el funnel no la manda a lavori)? */
export function isCasaLang(lang: string | null | undefined): boolean {
  const l = String(lang || "").trim().toLowerCase();
  return !!l && l in CASA_LANGS;
}

/** El jurado de la casa para esta lengua, o null. */
export function casaJuradoFor(lang: string | null | undefined) {
  const l = String(lang || "").trim().toLowerCase();
  return CASA_LANGS[l] ?? null;
}

// CARTERA del tablón: jurados por lengua. FUENTE VIVA = lavori
// (GET /api/motor/miembros, solo lectura, mismo token que las solicitudes;
// montado por lavori el 21-ago-2026 a petición de este repo). La tabla estática
// de abajo es SOLO respaldo si lavori no responde, y cubre las lenguas con
// carril fijo (padrón del 21-ago). Distinta de LAVORI_CANDIDATES: esa es el
// carril POR DEFECTO (quién recibe el pedido pagado y la solicitud si no se
// elige a nadie); la cartera es el universo del que se elige a mano desde la
// ficha del pedido o el builder ("todos los de la lengua" / "uno en concreto",
// orden Juan 21-ago: "inglés a Vanessa"). Fuera: lenguas no juradas del
// miembro, cuentas de prueba, plazas de equipo. FR no entra: el francés es de Juan.
export type LavoriMember = {
  id: string;
  nombre: string;
  tij?: string;
  langs: string[];
  // Señales de lavori (solo en vivo): canal=false es "buzón vacío" (ni email ni
  // push, lección 15-ago); enPaz = no molestar; disponible = su propio flag.
  canal?: boolean;
  enPaz?: boolean;
  disponible?: boolean;
  papelUnico?: boolean;
  nota?: string;
  // Señales en vivo para elegir solos hasta LAVORI_MAX_CANDIDATOS cuando "todos" no cabe.
  ultimaSesion?: string | null;
  push?: number;
  conTarifas?: boolean;
};
export const LAVORI_MEMBERS: LavoriMember[] = [
  // de
  { id: "ngus1uku6x5uw2pqbmflpbbt", nombre: "Morton Sebastian Peter Münster", tij: "11492", langs: ["de"], papelUnico: true },
  { id: "9eljdeppotd42zsco9ku4u9o", nombre: "Ana Lucía Martín", tij: "10003", langs: ["de"], disponible: false },
  { id: "sorcf8djafz6p03lgz2o7dco", nombre: "Francisco Báez De Aguilar González", tij: "3865", langs: ["de"], disponible: false },
  { id: "wlhz5dsun5d4r4537p7xw1se", nombre: "Isabel Wild", tij: "11409", langs: ["de"] },
  { id: "euel8mucj27x8cmtnpk5t8ke", nombre: "Jasmin Petersen", tij: "2227", langs: ["de"] },
  { id: "v7iyzs3y767ezplxfmw5mev4", nombre: "Josefina Corral", tij: "620", langs: ["de"] },
  { id: "6uc26g28spse8tjnalv7sv1w", nombre: "Marta Gómez-Monedero Pérez", tij: "11296", langs: ["de"], disponible: false },
  { id: "cspzplwhvout73fhkus1htt3", nombre: "María Blanca Iturriagagoitia Bassas", tij: "1352", langs: ["de"] },
  { id: "1p4auj9v5gydceol8cdtfxda", nombre: "Monika Miofsky Günter", tij: "1839", langs: ["de"], disponible: false },
  { id: "gaqmtpl22g4wy0x129rf2m9h", nombre: "Nicoletta Hedwig Jamin", tij: "5495", langs: ["de"] },
  { id: "89cqc4uiaxdx7awdxlmlzwmd", nombre: "Sabine Ulrike Buckmann de Villegas", tij: "408", langs: ["de"] },
  { id: "9tuk78v308erfd0r6eopvnts", nombre: "Sandra Ladero Gärtner", tij: "7928", langs: ["de"] },
  { id: "5no05rbjknmhyp379p2wr4br", nombre: "Silvia Arenas Cortés", tij: "6796", langs: ["de"] },
  { id: "vpr2xl4ftnbaiyewmjyw6sip", nombre: "Ángela Flores Delgado", tij: "7663", langs: ["de"] },
  // sv
  { id: "11liibyp9v5840itb6mth3r9", nombre: "Olaf Medina-Montoya Hellgren", tij: "1782", langs: ["sv"] },
  { id: "fcsm3y8xbbgepw42nkfjjhlf", nombre: "Anna Julia Fredriksson", tij: "11267", langs: ["sv"], nota: "tarifa alta" },
  { id: "ekrf1kzniamzr6v70f4jy6xy", nombre: "Cristina Barros De Lis Y Tubbe", tij: "284", langs: ["sv"] },
  { id: "bve1cp6a8gabkkhrirbtp9k4", nombre: "Ingrid Ringmar", tij: "6121", langs: ["sv"] },
  { id: "m01qzcgph8azbseamydykols", nombre: "Joaquín Gonzalez Moya", tij: "11420", langs: ["sv"], disponible: false },
  { id: "6fxlns5odn3iog7ohe82ld4s", nombre: "Kristina Stenhammar Olsson", tij: "2744", langs: ["sv"] },
  // ro
  { id: "8npqw6hd5vavn4maio2173lq", nombre: "Maria Murariu Ursu", tij: "11058", langs: ["ro"], papelUnico: true },
  // en
  { id: "43dwlkzsr6lsltpwcj32m88s", nombre: "Vanessa Bech", tij: "8272", langs: ["en"] },
  { id: "jhpkcc0kjnhvp1f1q8vpxk7x", nombre: "Alberto López (PALABRAS, SL)", tij: "1541", langs: ["en"] },
  { id: "s8ujfmeoxzrtch48bqkxdk4w", nombre: "Alfonso García Moreno", tij: "1042", langs: ["en"] },
  { id: "nn9ffizgaso8zm2d8276aep2", nombre: "Antonio Adolfo", tij: "3791", langs: ["en"] },
  { id: "myowfodr5vu1v0lexo9plxku", nombre: "Daniel Fernández Mellado", tij: "4624", langs: ["en"] },
  { id: "7uequciajq9t53t04bbz6qmq", nombre: "Karen Rosenberg", tij: "4186", langs: ["en"], enPaz: true },
  { id: "7ppqkolbpp77s85af3xadtp7", nombre: "Marta Moreno Perez", tij: "11502", langs: ["en", "nl"] },
  { id: "7ls14dacbfhk4adsywfke384", nombre: "María Fernández Álviz", tij: "853", langs: ["en"] },
  { id: "pbxr95jn67vehh9ek8v6n7o2", nombre: "María del Mar Rodríguez Vallejo", tij: "2446", langs: ["en"] },
  { id: "eefnoof6rfmnijfjovfk24py", nombre: "Nieves Andraca Díaz", tij: "140", langs: ["en"] },
  { id: "dkz2jykasewuhh0akjsguh6k", nombre: "Pilar Guzmán Gil", tij: "1267", langs: ["en"] },
  { id: "y5hu9dqd2u8jgjgaiethvey0", nombre: "Raquel Cascallana González", tij: "7073", langs: ["en"] },
  { id: "k3da8c8rw9avmc3ngz55vbmd", nombre: "Remedios Venegas Llucia", tij: "2896", langs: ["en"] },
  { id: "qetmckaaselyjwn072805xue", nombre: "Ángeles Garrido", tij: "1087", langs: ["en"] },
  // pt / it
  { id: "whvx8ft5w6wi50hchczh48hp", nombre: "Francisco Carballo Cruz", tij: "3783", langs: ["pt"], papelUnico: true },
  { id: "zyuep34us3e33h3fd98w3yyz", nombre: "Nielson Maycon de Souza Vilela", langs: ["pt"] },
  { id: "nhucqnd3q4znddxhe8qs5c51", nombre: "Cristina Aguilera Viladés", langs: ["pt"] },
  { id: "1h8tul4zycnayru8bsi1tmu4", nombre: "María Carmen Lencastre De Albuquerque Charrua", langs: ["pt"] },
  { id: "f4pyspe0hsa1ss99siaokqti", nombre: "María García Garmendia", tij: "4176", langs: ["it", "pt"], canal: false, nota: "sin email ni push" },
  { id: "imk4gzmqp0uhyfqku9fqs0mb", nombre: "Silvia Capón Sánchez", tij: "9161", langs: ["pt"], disponible: false },
  { id: "rk1x2kq63rm6ba6mco7c6u2k", nombre: "Juan Amor Fernández", tij: "132", langs: ["de", "en", "it", "pt", "ca"], nota: "nunca ha entrado; email sí" },
  { id: "0wd9lw0tiqgirkwfdd2rym30", nombre: "Joaquina Adelaide Sittima Tapiço", tij: "2710", langs: ["pt"] },
  { id: "9qsj4zctvn19gd3165d09po1", nombre: "Emilio Valiño del Río", tij: "2849", langs: ["pt"] },
  // nl
  { id: "s2vn1450z5rud0s03shffui3", nombre: "María Dolores Álvarez Estévez", tij: "11466", langs: ["nl"] },
  { id: "a2x1faeg08r1tiz4gt1d6hfv", nombre: "Daniela Cleintuar", tij: "11401", langs: ["nl"] },
  { id: "vo686ldt55z9yjd7dxrvl7gs", nombre: "Maaike Leen Lootens", tij: "3684", langs: ["nl"] },
  { id: "fiekx289i4ryrul7r8dx02le", nombre: "Roland Bakker", tij: "245", langs: ["nl"] },
  { id: "7mr5fqd974h56855ewum2cgh", nombre: "Conchita Siedenburg", tij: "2696", langs: ["nl"] },
  { id: "pa7e2eybfaor24x5pml85qk0", nombre: "Fabienne Annys", tij: "11471", langs: ["nl"] },
  { id: "fudopxw1a5rppkfazwztjfds", nombre: "Inge Luken", tij: "1117", langs: ["nl"], nota: "no emite facturas (exclusión 14-ago)" },
  { id: "flzteuv5vv4xoac1siivkrep", nombre: "Violette Renée Oudkerk", tij: "2065", langs: ["nl"] },
  // ar
  { id: "g45tpqggq16yn8q4r9ww2m5c", nombre: "Marta López", tij: "9514", langs: ["ar"], papelUnico: true },
  { id: "1f0j9vhune01xff5x3l1gi31", nombre: "Manuel Carmelo Feria García", tij: "850", langs: ["ar"], disponible: false },
  { id: "1s6cygiljkcwkkzebrfewloj", nombre: "María Belén Roncero Moreno", tij: "10449", langs: ["ar"] },
];

function sortDefaultsFirst(lang: string, miembros: LavoriMember[]): LavoriMember[] {
  const defaults = LAVORI_CANDIDATES[lang] || [];
  return [...miembros].sort(
    (a, b) =>
      Number(defaults.includes(b.id)) - Number(defaults.includes(a.id)) ||
      a.nombre.localeCompare(b.nombre, "es")
  );
}

/** Cartera ESTÁTICA (respaldo) de una lengua; los del carril por defecto primero. */
export function lavoriCarteraForLang(lang: string): LavoriMember[] {
  const l = String(lang || "").trim().toLowerCase();
  return sortDefaultsFirst(l, LAVORI_MEMBERS.filter((m) => m.langs.includes(l) && !LAVORI_NO_AVISAR[m.id]));
}

export function lavoriMemberName(id: string, cartera: LavoriMember[] = LAVORI_MEMBERS): string {
  return cartera.find((m) => m.id === id)?.nombre || LAVORI_MEMBERS.find((m) => m.id === id)?.nombre || id;
}

/** Lengua no española de un par del motor ("en->es" / "es->en" → en, EN>ES / ES>EN).
 * NO decide si se enruta (eso es lavoriRouteFromPair): solo parsea. */
export function lavoriLangFromPair(langPair?: string | null): { lang: string; par: string } | null {
  const normalized = String(langPair || "").trim().toLowerCase();
  if (!normalized) return null;
  const [from, to = "es"] = normalized.split("->");
  if (from && from !== "es" && /^[a-z]{2,3}$/.test(from)) return { lang: from, par: `${from.toUpperCase()}>ES` };
  if (to && to !== "es" && /^[a-z]{2,3}$/.test(to)) return { lang: to, par: `ES>${to.toUpperCase()}` };
  return null;
}

/** ¿El pedido es de una lengua de la casa? Entonces nada de lavori lo acepta ni lo asigna. */
export function isCasaPair(langPair?: string | null): boolean {
  const [from, to] = String(langPair || "").trim().toLowerCase().split(/\s*(?:->|→|>|-)\s*/);
  if (!from || !to) return false;
  return (from === "es" && isCasaLang(to)) || (to === "es" && isCasaLang(from));
}

const LAVORI_MIEMBROS_ENDPOINT =
  process.env.LAVORI_MIEMBROS_URL || "https://lavori.es/api/motor/miembros";

type LavoriMiembroWire = {
  id?: string;
  nombre?: string;
  tij?: string | null;
  pares?: string[];
  jurado?: boolean;
  email?: boolean;
  push?: number;
  papelUnico?: boolean;
  disponible?: boolean;
  enPaz?: boolean;
  canal?: boolean;
  ultimaSesion?: string | null;
  conTarifas?: boolean;
};

/** Mapea un miembro del endpoint de lavori a la forma de la cartera. Solo jurados
 * con pares con español; `langs` = lenguas no-ES de sus pares jurados. */
export function mapLavoriMiembro(w: LavoriMiembroWire): LavoriMember | null {
  const id = String(w?.id || "").trim();
  const nombre = String(w?.nombre || "").trim();
  if (!id || !nombre || w.jurado === false) return null;
  const langs = Array.from(
    new Set(
      (Array.isArray(w.pares) ? w.pares : [])
        .map((p) => String(p).toUpperCase().split(">"))
        .filter((parts) => parts.length === 2 && parts.includes("ES"))
        .map((parts) => (parts[0] === "ES" ? parts[1] : parts[0]).toLowerCase())
        .filter((l) => l && l !== "es")
    )
  );
  if (langs.length === 0) return null;
  return {
    id,
    nombre,
    ...(w.tij ? { tij: String(w.tij) } : {}),
    langs,
    canal: typeof w.canal === "boolean" ? w.canal : Boolean(w.email) || Number(w.push) > 0,
    enPaz: Boolean(w.enPaz),
    disponible: w.disponible !== false,
    // Solo se excluye a quien lavori marca EXPLÍCITAMENTE sin papel; si no lo dice, no se sabe.
    papelUnico: w.papelUnico === false ? false : w.papelUnico === true ? true : undefined,
    ultimaSesion: typeof w.ultimaSesion === "string" ? w.ultimaSesion : null,
    push: Number(w.push) || 0,
    ...(typeof w.conTarifas === "boolean" ? { conTarifas: w.conTarifas } : {}),
  };
}

/**
 * ¿Este miembro puede recibir HOY un encargo firme de esa lengua? De alta, en la
 * cartera viva, con canal y libre. Hallazgo del 4-sep (spec tarifa directa §7.2):
 * el tarifario cotizaba y ENVIABA sin mirar esto, y al pagar lavori rechazaba al
 * único candidato con 400 → pedido pagado al fallback de staff. Si lavori no
 * responde (`live:false`) NO se afirma nada: la estática lleva `disponible`
 * congelado del 21-ago y lavori "vuelve a libre" sola.
 */
export async function isLavoriMemberAvailable(
  lang: string,
  miembroId: string
): Promise<{ ok: boolean; live: boolean; reason?: string; nombre?: string }> {
  const cartera = await fetchLavoriCartera(lang);
  if (!cartera.live) return { ok: false, live: false, reason: `lavori sin respuesta (${cartera.error || "?"})` };
  const m = cartera.miembros.find((x) => x.id === miembroId);
  if (!m) return { ok: false, live: true, reason: "no está de alta en esa lengua (o ya no está en la cartera)" };
  if (m.canal === false) return { ok: false, live: true, reason: "sin canal (ni email ni push)", nombre: m.nombre };
  if (m.enPaz) return { ok: false, live: true, reason: "en paz (no molestar)", nombre: m.nombre };
  if (m.disponible === false) return { ok: false, live: true, reason: "no está libre", nombre: m.nombre };
  if (!tienePapelUnico(m)) return { ok: false, live: true, reason: "sin papel único firmado (no puede abrir los documentos)", nombre: m.nombre };
  return { ok: true, live: true, nombre: m.nombre };
}

/** Cartera de una lengua EN VIVO desde lavori; si no responde, la estática
 * (`live:false`). Nunca lanza: quien llama decide si puede seguir sin lavori. */
export async function fetchLavoriCartera(
  lang: string
): Promise<{ live: boolean; miembros: LavoriMember[]; error?: string }> {
  const l = String(lang || "").trim().toLowerCase();
  const fallback = (error: string) => ({ live: false, miembros: lavoriCarteraForLang(l), error });
  if (!/^[a-z]{2,3}$/.test(l)) return fallback("lengua ilegible");
  const secret = process.env.MOTOR_LAVORI_SECRET;
  if (!secret) return fallback("MOTOR_LAVORI_SECRET no configurado en el motor.");
  try {
    const res = await fetch(`${LAVORI_MIEMBROS_ENDPOINT}?lengua=${encodeURIComponent(l.toUpperCase())}`, {
      headers: { Authorization: `Bearer ${secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as { miembros?: LavoriMiembroWire[]; error?: string } | null;
    if (!res.ok || !Array.isArray(data?.miembros)) {
      return fallback(data?.error || `lavori respondió ${res.status}`);
    }
    const miembros = data.miembros
      .map(mapLavoriMiembro)
      .filter((m): m is LavoriMember => Boolean(m && m.langs.includes(l) && !LAVORI_NO_AVISAR[m.id]));
    return { live: true, miembros: sortDefaultsFirst(l, miembros) };
  } catch (err) {
    return fallback(err instanceof Error ? err.message : String(err));
  }
}

/** Tope del contrato de lavori (POST /api/motor/solicitudes: "candidatos obligatorios (1-10)").
 * Es una decisión suya (consejo 22-ago-2026, minimización RGPD: cuantos menos jurados vean
 * DNI y penales de quien no harán el encargo, mejor), no un límite técnico nuestro. */
export const LAVORI_MAX_CANDIDATOS = 10;

/** Elige solos hasta `max` jurados de la lengua cuando "todos" no cabe en el tope de
 * lavori (orden Juan 8-sep-2026: "debería elegir 10 al azar, los que tienen precios o
 * los que entran más"). Solo receptores (con canal, no en paz). Prioridad: carril por
 * defecto → hoja de tarifas en lavori (si lavori la manda) → disponible → última
 * sesión más reciente → con push. Los empates se rompen al azar, así no le toca
 * siempre a los mismos. */
/** Jurados que NO reciben encargos automáticos ni de respaldo (orden literal de
 * Juan, 9-sep-2026): Francisco tarda demasiado en cotizar y Silvia no está bien de
 * salud. Siguen en la cartera para elegirlos A MANO en el builder. */
export const LAVORI_NO_AUTO: Record<string, string> = {
  whvx8ft5w6wi50hchczh48hp: "Francisco Carballo Cruz: tarda demasiado en cotizar",
  imk4gzmqp0uhyfqku9fqs0mb: "Silvia Capón Sánchez: no está operativa",
};

/** Jurados a los que NO se les vuelve a avisar por NINGÚN camino (puerta, builder,
 * ficha de pedido, directo, pago, reapertura): salen de la cartera que ve el
 * motor y, por si acaso, de todo envío en sendLavoriSolicitud. A diferencia de
 * LAVORI_NO_AUTO, no se pueden elegir ni a mano. Orden de Juan, cruce con lavori
 * del 8-oct-2026. Siguen en LAVORI_MEMBER_COLLABORATOR_EMAIL: sus encargos
 * pasados tienen que seguir asignándose. */
export const LAVORI_NO_AVISAR: Record<string, string> = {
  "1h8tul4zycnayru8bsi1tmu4": "María Carmen Lencastre De Albuquerque Charrua: no volver a avisarla (orden Juan 8-oct-2026)",
  "0saaznz1jnylzn7ufmhd152c": "Margarita Aguiló Pastrana: «No me interesa» el 8-oct-2026, se le insistió 3 veces",
  zyuep34us3e33h3fd98w3yyz: "Nielson Maycon de Souza Vilela: fuera del reparto PT (orden Juan 16-nov-2026)",
};

export function isLavoriNoAvisar(id: string | null | undefined): boolean {
  return Boolean(id && LAVORI_NO_AVISAR[id]);
}

/** ¿Puede abrir los documentos? Sin papel único firmado lavori responde 403 al
 * abrir el encargo (8-oct-2026: 33 avisos, ninguno abierto). Solo se descarta con
 * `papelUnico === false` — la cartera estática no afirma nada de quien no marca. */
export function tienePapelUnico(m: Pick<LavoriMember, "papelUnico">): boolean {
  return m.papelUnico !== false;
}

/** Par «FR>ES» / «ES>FR» (con cualquier separador): lengua de la casa. */
export function isCasaPar(par: string | null | undefined): boolean {
  const [from, to] = String(par || "").trim().toLowerCase().split(/\s*(?:->|→|>|-)\s*/);
  if (!from || !to) return false;
  return (from === "es" && isCasaLang(to)) || (to === "es" && isCasaLang(from));
}

export function pickLavoriAuto(
  lang: string,
  cartera: LavoriMember[],
  max: number = LAVORI_MAX_CANDIDATOS,
  random: () => number = Math.random
): LavoriMember[] {
  const l = String(lang || "").toLowerCase();
  const carril = new Set(LAVORI_CANDIDATES[l] || []);
  const receptores = cartera.filter(
    (m) => m.canal !== false && !m.enPaz && !LAVORI_NO_AUTO[m.id] && !LAVORI_NO_AVISAR[m.id] && tienePapelUnico(m)
  );
  if (receptores.length <= max) return receptores;
  const score = (m: LavoriMember) => {
    let s = 0;
    if (carril.has(m.id)) s += 1_000_000;
    if (m.conTarifas) s += 100_000;
    if (m.disponible !== false) s += 10_000;
    const t = m.ultimaSesion ? Date.parse(m.ultimaSesion) : NaN;
    if (Number.isFinite(t)) {
      const dias = Math.max(0, (Date.now() - t) / 86_400_000);
      s += Math.max(0, 1_000 - Math.min(dias, 999)); // hoy ≈ 1000, hace un año ≈ 1
    }
    if ((m.push ?? 0) > 0) s += 5;
    return s;
  };
  const azar = new Map(receptores.map((m) => [m.id, random()] as const));
  return [...receptores]
    .sort((a, b) => score(b) - score(a) || (azar.get(a.id) ?? 0) - (azar.get(b.id) ?? 0))
    .slice(0, max);
}

export type LiveRouteResult =
  | { ok: true; route: LavoriRoute; respaldo: null | { sinAlta: string[]; motivo: string } }
  | { ok: false; error: string; sinAlta: string[] };

/**
 * Cruza el carril con la cartera VIVA de lavori antes de enviar. Desde el 27-ago
 * lavori solo acepta candidatos DE ALTA (han entrado alguna vez) y responde 400
 * "candidatos sin alta" al resto: el carril fijo PT/IT/CA a Juan Amor (nunca ha
 * entrado) tumbó 2 pedidos pagados y 4 leads entre el 2 y el 8-sep en silencio.
 * Regla (Juan 9-sep-2026): se quitan los que no están de alta; si no queda nadie,
 * respaldo con la cartera viva de la lengua (sin los vetados de LAVORI_NO_AUTO);
 * si tampoco hay nadie, error claro con nombres. Con la cartera estática
 * (`live:false`) no se afirma nada y el carril va tal cual. Puro: testable.
 */
export function applyLiveFallback(
  route: LavoriRoute,
  cartera: LavoriMember[],
  live: boolean,
  random: () => number = Math.random
): LiveRouteResult {
  if (!live) return { ok: true, route, respaldo: null };
  const porId = new Map(cartera.map((m) => [m.id, m] as const));
  const nombre = (id: string) => LAVORI_MEMBERS.find((m) => m.id === id)?.nombre || porId.get(id)?.nombre || id;
  // Quién NO puede recibirlo y por qué: sin alta (lavori rechaza el envío entero con
  // 400), sin papel único (403 al abrir el documento: 33 avisos sin abrir, 8-oct-2026)
  // o excluido a propósito (LAVORI_NO_AVISAR).
  const motivoFuera = (id: string): string | null => {
    if (LAVORI_NO_AVISAR[id]) return "excluido";
    const m = porId.get(id);
    if (!m) return "sin alta";
    if (!tienePapelUnico(m)) return "sin papel único";
    return null;
  };
  const deAlta = route.candidatos.filter((id) => !motivoFuera(id));
  const sinAlta = route.candidatos.filter((id) => motivoFuera(id));
  const quien = (ids: string[]) => ids.map((id) => `${nombre(id)} (${motivoFuera(id)})`).join(", ");
  if (sinAlta.length === 0) return { ok: true, route, respaldo: null };
  if (deAlta.length > 0) {
    return {
      ok: true,
      route: { ...route, candidatos: deAlta },
      respaldo: { sinAlta, motivo: `fuera del envío por no poder recibirlo en lavori: ${quien(sinAlta)}` },
    };
  }
  const pick = pickLavoriAuto(route.lang, cartera, LAVORI_MAX_CANDIDATOS, random);
  if (pick.length === 0) {
    const vetados = cartera.filter((m) => LAVORI_NO_AUTO[m.id]).map((m) => m.nombre);
    const sinPapel = cartera.filter((m) => !tienePapelUnico(m) && !LAVORI_NO_AUTO[m.id] && !LAVORI_NO_AVISAR[m.id]).map((m) => m.nombre);
    return {
      ok: false,
      sinAlta,
      error:
        `nadie de alta en lavori para ${route.par} que pueda abrir el documento: el carril (${quien(sinAlta)}) no puede` +
        (vetados.length ? `; ${vetados.join(", ")} no recibe automáticos` : "") +
        (sinPapel.length ? `; sin papel único firmado (no pueden abrir el documento): ${sinPapel.join(", ")}` : "") +
        ". Pedirlo a mano a quien tenga papel único o llamar al jurado del carril para que use su pase.",
    };
  }
  return {
    ok: true,
    route: { ...route, candidatos: pick.map((m) => m.id) },
    respaldo: {
      sinAlta,
      motivo: `RESPALDO: el carril (${quien(sinAlta)}) no puede recibirlo en lavori → enviado a la cartera viva de ${route.lang.toUpperCase()} con papel único: ${pick.map((m) => m.nombre).join(", ")}`,
    },
  };
}

/** Resuelve los candidatos de una solicitud manual. Sin selección → carril por
 * defecto. Con selección → solo ids de la cartera de ESA lengua (un id de otra
 * lengua, desconocido o una lista vacía se rechazan: nadie recibe un sobre por
 * error). La cartera la pasa quien llama (viva o estática). */
export function resolveLavoriCandidatos(
  route: LavoriRoute,
  requested: unknown,
  cartera: LavoriMember[]
): { ok: true; candidatos: string[]; elegidos: boolean } | { ok: false; error: string } {
  if (requested === undefined || requested === null) {
    if (route.candidatos.length === 0) return { ok: false, error: "Elige al menos un jurado del tablón." };
    return { ok: true, candidatos: route.candidatos, elegidos: false };
  }
  if (!Array.isArray(requested) || requested.length === 0) {
    return { ok: false, error: "Elige al menos un jurado del tablón." };
  }
  const ids = Array.from(new Set(requested.map((x) => String(x || "").trim()).filter(Boolean)));
  const validos = new Set(cartera.filter((m) => m.langs.includes(route.lang)).map((m) => m.id));
  const fuera = ids.filter((id) => !validos.has(id));
  if (ids.length === 0 || fuera.length > 0) {
    return {
      ok: false,
      error: `Candidato fuera de la cartera de ${route.lang.toUpperCase()}: ${fuera.join(", ") || "(vacío)"}.`,
    };
  }
  const sinPapel = cartera.filter((m) => ids.includes(m.id) && !tienePapelUnico(m)).map((m) => m.nombre);
  if (sinPapel.length > 0) {
    return {
      ok: false,
      error: `Sin papel único firmado (no pueden abrir los documentos, lavori responde 403): ${sinPapel.join(", ")}. Quítalos de la elección.`,
    };
  }
  if (ids.length > LAVORI_MAX_CANDIDATOS) {
    return {
      ok: false,
      error: `lavori admite como máximo ${LAVORI_MAX_CANDIDATOS} jurados por solicitud y has elegido ${ids.length}. Elige hasta ${LAVORI_MAX_CANDIDATOS}.`,
    };
  }
  return { ok: true, candidatos: ids, elegidos: true };
}

/** Ruta para una solicitud MANUAL: el carril fijo si existe; si no, toda la
 * cartera viva de la lengua que pueda recibir (con canal, no en paz). Así una
 * lengua sin carril (p. ej. polaco) se puede pedir a mano desde la ficha sin
 * abrir un carril automático para los pedidos pagados. */
export function lavoriManualRoute(langPair: string | null | undefined, cartera: LavoriMember[]): LavoriRoute | null {
  const fixed = lavoriRouteFromPair(langPair);
  // lavori rechaza la solicitud ENTERA (400) si un candidato no está libre
  // (caso AR 21-sep: Manuel Carmelo con disponible=false tumbaba a las otras dos).
  if (fixed) {
    // Tampoco los que no abrirían el documento (sin papel único) ni los excluidos.
    const noLibres = new Set(cartera.filter((m) => m.disponible === false || !tienePapelUnico(m)).map((m) => m.id));
    return { ...fixed, candidatos: fixed.candidatos.filter((id) => !noLibres.has(id) && !LAVORI_NO_AVISAR[id]) };
  }
  const parsed = lavoriLangFromPair(langPair);
  if (!parsed) return null;
  const candidatos = cartera
    .filter(
      (m) =>
        m.langs.includes(parsed.lang) && m.canal !== false && !m.enPaz && m.disponible !== false && tienePapelUnico(m) && !LAVORI_NO_AVISAR[m.id]
    )
    .map((m) => m.id);
  return { lang: parsed.lang, par: parsed.par, candidatos };
}

// Miembro de lavori → email del Collaborator de tj.net (para cerrar la vuelta:
// asignación al aceptar + devengo al subir factura). Ampliar junto a CANDIDATES.
export const LAVORI_MEMBER_COLLABORATOR_EMAIL: Record<string, string> = {
  ngus1uku6x5uw2pqbmflpbbt: "morton.muenster@gmx.de", // Morton Sebastian Peter Münster
  d0r33qednt3mmjojswd02b3i: "gema.quinonero@gmail.com", // Maria Gema Quiñonero Mateos (interpretación fr)
  "8npqw6hd5vavn4maio2173lq": "tradintro@gmail.com", // Maria Murariu Ursu (Collaborator ro)
  "43dwlkzsr6lsltpwcj32m88s": "bechtraducciones@gmail.com", // Vanessa Bech (Collaborator en)
  exwzhhwv5fyegllvblt76uvb: "info@lyltraduccionesprofesionales.com", // María Lourdes Yagüe Lobo (Collaborator en, alta 14-sep-2026)
  a2x1faeg08r1tiz4gt1d6hfv: "interprete.daniela@gmail.com", // Daniela Cleintuar (Collaborator nl, alta 14-sep-2026)
  k1obdgqfpxszjzr4za8rnc7x: "miguelros8@gmail.com", // Miguel Ros González (Collaborator it, T-IJ 11136, alta 15-sep-2026; fiscal pendiente)
  "1h8tul4zycnayru8bsi1tmu4": "carmen.lencastre@gmail.com", // María Carmen Lencastre (Collaborator pt, alta 21-sep-2026)
  zyuep34us3e33h3fd98w3yyz: "nielson@icam.es", // Nielson Maycon de Souza Vilela (Collaborator pt, SL, alta 30-sep-2026)
  g45tpqggq16yn8q4r9ww2m5c: "info@madeintranslation.com", // Marta López (Collaborator ar, Made in Translation Ltd, 3-nov-2026)
  nhucqnd3q4znddxhe8qs5c51: "cristinaaguileraes@yahoo.es", // Cristina Aguilera Viladés (Collaborator pt, encargo cerrado PT>ES, alta 21-nov-2026)
};

export type LavoriRoute = { lang: string; par: string; candidatos: string[] };

/** Decide si un par de lenguas del motor se enruta a lavori AUTOMÁTICAMENTE
 * (pedido pagado), y con qué par direccional: solo carriles fijos. Para pedir a
 * mano a cualquier lengua con cartera, ver lavoriManualRoute. */
export function lavoriRouteFromPair(langPair?: string | null): LavoriRoute | null {
  const normalized = String(langPair || "").trim().toLowerCase();
  if (!normalized) return null;
  const [from, to = "es"] = normalized.split("->");
  if (LAVORI_CANDIDATES[from]) {
    return { lang: from, par: `${from.toUpperCase()}>ES`, candidatos: LAVORI_CANDIDATES[from] };
  }
  if (LAVORI_CANDIDATES[to]) {
    return { lang: to, par: `ES>${to.toUpperCase()}`, candidatos: LAVORI_CANDIDATES[to] };
  }
  return null;
}

/** paraTi = 75% del neto (margen 25% de la casa); precioCliente = neto. En euros con 2 decimales. */
export function bridgeAmounts(amountCents: number): { paraTi: string; precioCliente: string } {
  const netoCents = Math.round(amountCents / 1.21);
  const paraTiCents = Math.round(netoCents * 0.75);
  return {
    paraTi: (paraTiCents / 100).toFixed(2),
    precioCliente: (netoCents / 100).toFixed(2),
  };
}

/** Descripción SIN PII: tipo/volumen, jamás el título del pedido (puede llevar nombres). */
export function bridgeDescription(opts: { docCount: number; words?: number | null; par: string }): string {
  const docs = opts.docCount === 1 ? "1 documento PDF" : `${opts.docCount} documentos PDF`;
  const palabras = opts.words ? ` (~${opts.words} palabras)` : "";
  return `${docs}${palabras} — traducción jurada ${opts.par}. Encargo de la casa; el documento va en el sobre.`;
}

export type BridgeDoc = {
  nombre: string;
  contentType: string;
  url: string; // lavori la descarga server-side y no la persiste
  bytes: number; // lavori verifica tamaño y hash: si no cuadran, 422 y no crea nada
  sha256: string;
};

export type SolicitudPayload = {
  ref: string;
  par: string;
  descripcion: string;
  palabras?: number;
  plazo?: string;
  // Ausentes => SOLICITUD DE PRECIO (adenda 11-ago-2026 del contrato): mismo
  // carril dirigido, pero el candidato ve los documentos y propone su precio.
  paraTi?: string;
  precioCliente?: string;
  // Adenda 12-ago-2026: especificaciones del encargo (≤2000 chars); lavori las
  // concatena a la descripción que ve el candidato. Sin PII del cliente.
  especificaciones?: string;
  // Solo solicitudes de precio (21-sep-2026): coste que ya se pagó por esos
  // tipos de documento, en euros con 2 decimales. Orientativo: NUNCA paraTi.
  cifraOrientativa?: string;
  candidatos: string[];
  documentos: BridgeDoc[];
};

/** Solicitud de PRECIO (sin paraTi): el candidato ve los documentos y propone su
 * precio. Ref con sufijo propio para no chocar con la idempotencia del carril
 * pagado si el mismo pedido se envía después como encargo con precio. */
export function buildPriceRequestPayload(opts: {
  reference: string;
  route: LavoriRoute;
  words?: number | null;
  especificaciones?: string | null;
  documentos: BridgeDoc[];
  cifra?: { cents: number; tipos: string[] } | null;
}): SolicitudPayload {
  const docs =
    opts.documentos.length === 1 ? "1 documento PDF" : `${opts.documentos.length} documentos PDF`;
  const palabras = opts.words ? ` (~${opts.words} palabras)` : "";
  const especificaciones = String(opts.especificaciones || "").trim().slice(0, 2000);
  const cifra = opts.cifra && opts.cifra.cents > 0 ? opts.cifra : null;
  const propuesta = cifra
    ? ` Te proponemos ${(cifra.cents / 100).toFixed(2).replace(".", ",")} € (lo que se ha pagado antes por ${cifra.tipos.join(", ")}). Confírmalo o pasa tu precio.`
    : "";
  return {
    ref: `${opts.reference}-precio`,
    par: opts.route.par,
    descripcion: `${docs}${palabras} — traducción jurada ${opts.route.par}. Solicitud de precio de la casa: abre «Documentos del encargo» y pasa tu precio.${propuesta}`,
    ...(opts.words ? { palabras: opts.words } : {}),
    ...(especificaciones ? { especificaciones } : {}),
    ...(cifra ? { cifraOrientativa: (cifra.cents / 100).toFixed(2) } : {}),
    candidatos: opts.route.candidatos,
    documentos: opts.documentos,
  };
}

export function buildSolicitudPayload(opts: {
  reference: string;
  route: LavoriRoute;
  amountCents: number;
  words?: number | null;
  dueDate?: Date | null;
  documentos: BridgeDoc[];
  /** Tarifario aprendido: cifra YA acordada con el jurado (no se aplica el 75/25). */
  paraTiCents?: number | null;
  especificaciones?: string | null;
}): SolicitudPayload {
  const { paraTi, precioCliente } = opts.paraTiCents
    ? {
        paraTi: (opts.paraTiCents / 100).toFixed(2),
        precioCliente: (Math.round(opts.amountCents / 1.21) / 100).toFixed(2),
      }
    : bridgeAmounts(opts.amountCents);
  const especificaciones = String(opts.especificaciones || "").trim().slice(0, 2000);
  return {
    ref: opts.reference,
    par: opts.route.par,
    descripcion: bridgeDescription({
      docCount: opts.documentos.length,
      words: opts.words,
      par: opts.route.par,
    }),
    ...(opts.words ? { palabras: opts.words } : {}),
    ...(opts.dueDate ? { plazo: opts.dueDate.toISOString().slice(0, 10) } : {}),
    ...(especificaciones ? { especificaciones } : {}),
    paraTi,
    precioCliente,
    candidatos: opts.route.candidatos,
    documentos: opts.documentos,
  };
}

// El empaquetado de documentos (descarga + bytes + sha256) vive en
// lib/lavori-sobre.ts (solo servidor: usa node:crypto y este módulo lo importan
// componentes cliente).

export type SolicitudResult =
  | { ok: true; encargoId: string; repetido: boolean }
  | { ok: false; error: string };

/* Fase 2 (contrato research/contrato-fase2-eventos-2026-08-12.md, repo lavori):
   el cliente acepta/paga el presupuesto → se comunica al encargo EXISTENTE de
   lavori con LA CIFRA DEL PROPIO TRADUCTOR (jamás recalculada). 409 = el encargo
   ya no está publicado (aceptado/cerrado/retirado): lavori no toca nada y el
   motor avisa a staff con el estado. */

const LAVORI_PRECIO_ACEPTADO_ENDPOINT =
  process.env.LAVORI_PRECIO_ACEPTADO_URL || "https://lavori.es/api/motor/precio-aceptado";

export type PrecioAceptadoResult =
  | { ok: true; repetido: boolean }
  | { ok: false; conflicto: true; estado: string; motivoCierre: string | null; aceptadoPor: string | null; loLlevoYo?: boolean }
  | { ok: false; conflicto?: false; error: string };

const nameTokens = (x: string | null | undefined) =>
  String(x || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);

/** Misma persona si los tokens de uno caben en el otro («Maria Lourdes Yagüe» ⊂
 * «María Lourdes Yagüe Lobo»); así un nombre más corto o sin tilde no dispara un cambio. */
export function sameTranslatorName(a: string | null | undefined, b: string | null | undefined): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  const [corto, largo] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return corto.every((t) => largo.includes(t));
}

/** Contrato real de lavori (3e2b5b2): el 409 de precio_aceptado trae
 * {estado, motivoCierre, aceptadoPor}. La ÚNICA caducidad es estado «cancelado» con
 * motivoCierre «caducado». Cualquier otro motivoCierre (reasignado, duplicado, cliente,
 * otro, asignado_fuera, retirado_recib, no_hace_falta, lo_hago_yo, fuera_lavori,
 * presup_fuera) es una retirada a propósito y NO reactiva; «lo llevo yo» tampoco, y un
 * estado aceptado o finalizado con aceptadoPor, jamás. */
export function isEncargoCaducado(c: {
  estado?: string | null;
  motivoCierre?: string | null;
  aceptadoPor?: string | null;
}): boolean {
  if (c.aceptadoPor) return false;
  return c.estado === "cancelado" && c.motivoCierre === "caducado";
}

/** Ref de reactivación: lavori devuelve 200 «repetido» (sin abrir nada) si se reenvía la
 * MISMA ref aunque el encargo esté caducado. Se reabre con `<pedido>-R<n>`, la primera
 * no usada. */
export function nextReactivationRef(reference: string, usadas: Array<string | null | undefined>): string {
  const set = new Set(usadas.map((x) => String(x || "")));
  for (let n = 1; n < 50; n++) if (!set.has(`${reference}-R${n}`)) return `${reference}-R${n}`;
  return `${reference}-R${Date.now()}`;
}

/** Encargos que un pedido abrió en lavori y habría que retirar al asignarlo fuera: el
 * dirigido (motorRef = referencia), la solicitud de precio de la ficha («-precio») y CADA
 * reactivación (`refReactivada`, «-R<n>», eventos solicitud_enviada con reactivado:true). */
export function motorRefsDelPedido(
  reference: string,
  eventos: Array<{ type: string; payload: unknown }>
): Array<{ motorRef: string; payload: { candidatos?: unknown } | null }> {
  const p = (e: { payload: unknown }) => e.payload as { reactivado?: unknown; refReactivada?: unknown; candidatos?: unknown } | null;
  const out: Array<{ motorRef: string; payload: { candidatos?: unknown } | null }> = [];
  const dirigido = eventos.find((e) => e.type === "lavori.solicitud_enviada" && !p(e)?.reactivado);
  if (dirigido) out.push({ motorRef: reference, payload: p(dirigido) });
  const precio = eventos.find((e) => e.type === "lavori.solicitud_precio_enviada");
  if (precio) out.push({ motorRef: `${reference}-precio`, payload: p(precio) });
  for (const e of eventos) {
    const r = p(e)?.reactivado ? String(p(e)?.refReactivada || "") : "";
    if (e.type === "lavori.solicitud_enviada" && r && !out.some((x) => x.motorRef === r)) out.push({ motorRef: r, payload: p(e) });
  }
  return out;
}

/** motorRef de lavori → referencia del pedido (o de la solicitud LEAD-…): quita los
 * sufijos «-precio» (solicitud de precio) y «-R<n>» (reactivación). Única fuente para
 * eventos entrantes, estado, «lo llevo yo» y cualquier cubre[].motorRef de facturas. */
export function orderRefFromMotorRef(motorRef: string | null | undefined): string {
  return String(motorRef || "").trim().replace(/-precio$/, "").replace(/-R\d+$/, "");
}

/** Un `repetido` de lavori al reactivar solo vale como éxito si el ref -R<n> es una que
 * ya teníamos anotada como reactivación; si no, lavori tenía OTRO encargo con esa ref. */
export function repetidoEsReactivacionPropia(ref: string | null | undefined, anotadas: Array<string | null | undefined>): boolean {
  const r = String(ref || "").trim();
  return Boolean(r) && anotadas.some((x) => String(x || "").trim() === r);
}

/** ¿El pedido ya tiene traductor? Entonces nunca se abre otro encargo a otro jurado. */
export function motivoPedidoConTraductor(o: {
  assignedTo?: string | null;
  asignadosAceptados?: string[];
  asignacionDirecta?: boolean;
}): string | null {
  if (o.assignedTo?.trim()) return `ya tiene traductor (${o.assignedTo.trim()})`;
  if (o.asignadosAceptados && o.asignadosAceptados.length > 0) return `ya tiene traductor (${o.asignadosAceptados[0]})`;
  if (o.asignacionDirecta) return "ya se asignó a mano («Precio ya pactado»)";
  return null;
}

/** Una solicitud RETIRED solo es reactivable si lavori la retiró POR CADUCIDAD
 * (handleRetiradoEnLavori deja «Retirada en lavori (motivo, quien) retirado-lavori:…»).
 * Cualquier otra retirada, o una nota de reasignación/«Precio ya pactado», la deja cerrada. */
export function isRetiradaPorCaducidad(notas: string | null | undefined): boolean {
  const n = String(notas || "");
  if (!n.includes("retirado-lavori:")) return false;
  if (/retirada para reabrir|asignado_fuera|Precio ya pactado|Retirada en lavori por/i.test(n)) return false;
  const motivos = Array.from(n.matchAll(/Retirada en lavori \(([^,)]*)/g)).map((x) => x[1].toLowerCase());
  return motivos.length > 0 && motivos.every((x) => x.trim() === "caducado");
}

export async function sendLavoriPrecioAceptado(payload: {
  ref: string; // motor_ref EXACTA del encargo en lavori (leads: LEAD-XXXX-precio)
  precioParaTi: string; // euros con 2 decimales — la cifra que propuso el traductor
  nota?: string; // ≤500, va al chat del encargo; sin PII del cliente
  refPedido?: string; // nº de pedido de la casa (≤32) para cruzar la tarjeta de lavori con tj.net
  pagadoEn?: Date | null; // contrato 3-oct (E): el cliente ya ha pagado
}): Promise<PrecioAceptadoResult> {
  const secret = process.env.MOTOR_LAVORI_SECRET;
  if (!secret) {
    return { ok: false, error: "MOTOR_LAVORI_SECRET no configurado en el motor." };
  }
  try {
    const res = await fetch(LAVORI_PRECIO_ACEPTADO_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ref: payload.ref,
        precioParaTi: payload.precioParaTi,
        ...(payload.nota ? { nota: payload.nota.slice(0, 500) } : {}),
        ...(payload.refPedido ? { refPedido: payload.refPedido.slice(0, 32) } : {}),
        ...(payload.pagadoEn ? { pagado: true, pagadoEn: payload.pagadoEn.toISOString() } : {}),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; repetido?: boolean; estado?: string; motivoCierre?: string | null; aceptadoPor?: string; error?: string }
      | null;
    if (res.ok && data?.ok) {
      return { ok: true, repetido: Boolean(data.repetido) };
    }
    if (res.status === 409) {
      return {
        ok: false,
        conflicto: true,
        estado: data?.estado || "desconocido",
        motivoCierre: data?.motivoCierre || null,
        aceptadoPor: data?.aceptadoPor || null,
        // «Lo llevo yo» (contrato 3-oct, D): Juan se ha reservado el encargo en lavori.
        loLlevoYo: data?.error === "lo_llevo_yo",
      };
    }
    return { ok: false, error: data?.error || `lavori respondió ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || "fallo de red hacia lavori" };
  }
}

/** Punto común de salida hacia lavori (puerta, builder, ficha de pedido, pago,
 * directo, reapertura). Dos reglas que no dependen de quien llame:
 * - Francés = Juan (CASA_LANGS): un par FR no sale, salvo `forzarCasa` (staff desde
 *   el builder con candidatos elegidos A MANO). Hasta el 8-oct tres solicitudes
 *   FR>ES fueron a 7 jurados por caminos que no miraban la regla.
 * - Nadie de LAVORI_NO_AVISAR recibe nada, aunque lo traiga la lista. */
export async function sendLavoriSolicitud(
  payload: SolicitudPayload,
  opts: { forzarCasa?: boolean } = {}
): Promise<SolicitudResult> {
  if (isCasaPar(payload.par) && !opts.forzarCasa) {
    return {
      ok: false,
      error: `El par ${payload.par} lo jura la casa: no sale a lavori salvo que lo fuerces a mano desde el constructor con candidatos elegidos.`,
    };
  }
  const aviso = payload.candidatos.filter((id) => !LAVORI_NO_AVISAR[id]);
  if (aviso.length === 0) {
    return { ok: false, error: "Todos los candidatos están excluidos de los avisos (LAVORI_NO_AVISAR): nadie a quien enviar." };
  }
  if (aviso.length !== payload.candidatos.length) payload = { ...payload, candidatos: aviso };
  const secret = process.env.MOTOR_LAVORI_SECRET;
  if (!secret) {
    return { ok: false, error: "MOTOR_LAVORI_SECRET no configurado en el motor." };
  }
  try {
    const res = await fetch(LAVORI_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60_000),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; encargoId?: string; repetido?: boolean; error?: string }
      | null;
    if (res.ok && data?.ok && data.encargoId) {
      return { ok: true, encargoId: data.encargoId, repetido: Boolean(data.repetido) };
    }
    // 413 = lo corta Vercel antes de su handler: ellos no se enteran de nada.
    // El aviso a staff es el ÚNICO rastro que va a quedar del envío.
    if (res.status === 413) {
      return {
        ok: false,
        error:
          "el sobre superó el límite de tamaño de lavori (413) — no ha llegado y allí no queda registro; comprimir los PDF y reenviar",
      };
    }
    return { ok: false, error: data?.error || `lavori respondió ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || "fallo de red hacia lavori" };
  }
}

// Retirada de un encargo (POST /api/motor/retirada, lavori a16e97b, 24-sep-2026).
// 200 retirado:true|false → ya no está vivo en lavori; 409 ya_adjudicado → alguien lo
// tiene y NO se retira. Cualquier otra respuesta o un timeout: no consta retirado.
const LAVORI_RETIRADA_ENDPOINT = LAVORI_ENDPOINT.replace(/\/solicitudes$/, "/retirada");

export type LavoriRetiradaResult =
  | { ok: true; retirado: boolean; estado: string | null }
  | { ok: false; adjudicado?: { nombre: string | null; desde: string | null; estado: string | null }; error: string };

// forzar (lavori 80e68cd, contrato 3-oct): solo con motivo asignado_fuera o cliente;
// retira también un encargo ya aceptado si no tiene entrega, factura ni pago.
export async function retireLavoriEncargo(
  motorRef: string,
  motivo: "reasignado" | "duplicado" | "cliente" | "otro" | "asignado_fuera" = "otro",
  forzar = false
): Promise<LavoriRetiradaResult> {
  const secret = process.env.MOTOR_LAVORI_SECRET;
  if (!secret) return { ok: false, error: "MOTOR_LAVORI_SECRET no configurado en el motor." };
  try {
    const res = await fetch(LAVORI_RETIRADA_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ motorRef, motivo, ...(forzar ? { forzar: true } : {}) }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => null)) as any;
    if (res.status === 200 && data?.ok) return { ok: true, retirado: Boolean(data.retirado), estado: data.estado ?? null };
    if (res.status === 409 && data?.error === "ya_adjudicado") {
      return {
        ok: false,
        adjudicado: { nombre: data.nombre ?? null, desde: data.desde ?? null, estado: data.estado ?? null },
        error: `ya lo tiene ${data.nombre || "un jurado"} en lavori (${data.estado || "adjudicado"})`,
      };
    }
    return { ok: false, error: data?.error || `lavori respondió ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message || "fallo de red hacia lavori" };
  }
}
