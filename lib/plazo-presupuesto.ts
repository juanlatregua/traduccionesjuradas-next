export type PlazoLang = "es" | "fr" | "en" | "de" | "pt";

const T: Record<PlazoLang, { hora: string; hoy: string; manana: string; lunes: string; breve: string }> = {
  es: { hora: "en 1 hora o menos", hoy: "hoy a partir de las 8:00", manana: "mañana a partir de las 8:00", lunes: "el lunes a partir de las 8:00", breve: "en breve" },
  fr: { hora: "en 1 heure ou moins", hoy: "aujourd'hui à partir de 8 h", manana: "demain à partir de 8 h", lunes: "lundi à partir de 8 h", breve: "sous peu" },
  en: { hora: "within 1 hour", hoy: "today from 8:00 am (Spain time)", manana: "tomorrow from 8:00 am (Spain time)", lunes: "on Monday from 8:00 am (Spain time)", breve: "shortly" },
  de: { hora: "innerhalb einer Stunde", hoy: "heute ab 8:00 Uhr (spanische Zeit)", manana: "morgen ab 8:00 Uhr (spanische Zeit)", lunes: "am Montag ab 8:00 Uhr (spanische Zeit)", breve: "in Kürze" },
  pt: { hora: "em 1 hora ou menos", hoy: "hoje a partir das 8:00 (horário da Espanha)", manana: "amanhã a partir das 8:00 (horário da Espanha)", lunes: "na segunda-feira a partir das 8:00 (horário da Espanha)", breve: "em breve" },
};

export const EN_BREVE: Record<PlazoLang, string> = { es: T.es.breve, fr: T.fr.breve, en: T.en.breve, de: T.de.breve, pt: T.pt.breve };

const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function madrid(now: Date): { dow: number; hour: number } {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { dow: DOW[get("weekday")] ?? 0, hour: Number(get("hour")) % 24 };
}

export function plazoPresupuesto(lang: PlazoLang, isFr: boolean, now: Date): string {
  const t = T[lang] ?? T.es;
  if (!isFr) return t.breve;
  const { dow, hour } = madrid(now);
  const laborable = dow >= 1 && dow <= 5;
  if (laborable && hour >= 8 && hour < 20) return t.hora;
  if (laborable && hour < 8) return t.hoy;
  if (dow === 5 || dow === 6) return t.lunes;
  return t.manana;
}

/* ───────────── Plazo de entrega FR (orden de Juan, 10-dic-2026) ───────────── */

export const FR_DELIVERY_TERM = "1 día hábil desde el pago";
export const FR_TERM_HOURS = "si lo confirmas hoy, 3-4 horas desde el pago";
const FR_TERM_BEFORE_13 = (dia: string | null) => `si lo confirmas hoy, ${dia ? `el ${dia}` : "mañana"} antes de las 13:00`;
export const FR_SHORT_MAX_PAGES = 2;
export const FR_AUTO_DAILY_CAP = 10;
export const FR_AUTO_MAX_DOCS = 3;
export const FR_AUTO_MAX_TOTAL_PAGES = 6;
export const LOTE_GRANDE = "lote grande: revisar plazo";
const FR_DAY_START_MIN = 9 * 60;
const FR_DAY_END_MIN = 19 * 60;
const FR_HOURS_CUTOFF_MIN = 15 * 60;
const FR_NEXT_DAY_MIN = 13 * 60;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

type MadridParts = { y: number; m: number; d: number; dow: number; min: number };

function madridParts(t: Date): MadridParts {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(t)
      .map((x) => [x.type, x.value])
  );
  return { y: Number(p.year), m: Number(p.month) - 1, d: Number(p.day), dow: DOW[p.weekday] ?? 0, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

/** Instante de las `min` (minutos desde medianoche) del día y/m/d en Madrid. */
function madridAt(y: number, m: number, d: number, min: number): Date {
  const guess = Date.UTC(y, m, d, 0, min);
  const p = madridParts(new Date(guess));
  const offset = Date.UTC(p.y, p.m, p.d, 0, p.min) - guess;
  return new Date(guess - offset);
}

const ymd = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const isBusiness = (y: number, m: number, d: number, holidays: ReadonlySet<string>) => {
  const dow = new Date(Date.UTC(y, m, d)).getUTCDay();
  return dow >= 1 && dow <= 5 && !holidays.has(ymd(y, m, d));
};

function nextBusinessDay(p: Pick<MadridParts, "y" | "m" | "d">, holidays: ReadonlySet<string>): { y: number; m: number; d: number; offsetDays: number } {
  for (let i = 1; i < 30; i++) {
    const n = new Date(Date.UTC(p.y, p.m, p.d + i));
    if (isBusiness(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), holidays)) return { y: n.getUTCFullYear(), m: n.getUTCMonth(), d: n.getUTCDate(), offsetDays: i };
  }
  const n = new Date(Date.UTC(p.y, p.m, p.d + 1));
  return { y: n.getUTCFullYear(), m: n.getUTCMonth(), d: n.getUTCDate(), offsetDays: 1 };
}

/** Páginas totales del lote; null si alguno no tiene páginas conocidas (o no hay documentos). */
export function totalPages(docPages: readonly (number | null | undefined)[] | null | undefined): number | null {
  if (!docPages || docPages.length === 0) return null;
  let total = 0;
  for (const p of docPages) {
    const n = Number(p);
    if (!Number.isFinite(n) || n <= 0) return null;
    total += n;
  }
  return total;
}

/** FR_PLAZO_HORAS: on (por defecto) | off (todo vuelve a «1 día hábil desde el pago»). */
export function frPlazoHorasOn(raw: string | null | undefined): boolean {
  return String(raw || "").trim().toLowerCase() !== "off";
}

/** Plazo FR que se promete: lote de 1-2 hojas en total, L-V 9:00-15:00 → 3-4 horas; si no, el siguiente día hábil antes de las 13:00.
 *  Más de 2 hojas, páginas sin saber o FR_PLAZO_HORAS=off → 1 día hábil. Condicionado a confirmar hoy: el texto queda fijo en el borrador. */
export function frDeliveryTerm(now: Date, opts: { docPages: readonly (number | null | undefined)[] | null; holidays?: ReadonlySet<string>; horas?: boolean }): string {
  const total = totalPages(opts.docPages);
  if (opts.horas === false || total === null || total > FR_SHORT_MAX_PAGES) return FR_DELIVERY_TERM;
  const holidays = opts.holidays ?? new Set<string>();
  const p = madridParts(now);
  if (isBusiness(p.y, p.m, p.d, holidays) && p.min >= FR_DAY_START_MIN && p.min < FR_HOURS_CUTOFF_MIN) return FR_TERM_HOURS;
  const next = nextBusinessDay(p, holidays);
  return FR_TERM_BEFORE_13(next.offsetDays === 1 ? null : DIAS[new Date(Date.UTC(next.y, next.m, next.d)).getUTCDay()]);
}

const FR_HOURS_TERMS = new Set([FR_TERM_HOURS, FR_TERM_BEFORE_13(null), ...DIAS.slice(1, 6).map((d) => FR_TERM_BEFORE_13(d))]);

/** Solo los textos exactos que produce frDeliveryTerm. */
export function isFrHoursTerm(term: string | null | undefined): boolean {
  return FR_HOURS_TERMS.has(String(term || "").trim());
}

/** Lote que puede salir solo con plazo FR: cada documento ≤2 hojas conocidas, como mucho 3 documentos y 6 hojas. null = cabe. */
export function frLoteReason(docPages: readonly (number | null | undefined)[]): string | null {
  const total = totalPages(docPages);
  if (total === null || docPages.length > FR_AUTO_MAX_DOCS || total > FR_AUTO_MAX_TOTAL_PAGES) return LOTE_GRANDE;
  return docPages.some((p) => Number(p) > FR_SHORT_MAX_PAGES) ? LOTE_GRANDE : null;
}

/** «3-4 horas»: suma horas hábiles (L-V 9:00-19:00 Madrid, sin festivos) desde el pago. */
export function addFrBusinessHours(from: Date, hours: number, holidays: ReadonlySet<string> = new Set()): Date {
  let left = Math.round(hours * 60);
  let p = madridParts(from);
  let fromMin = p.min;
  for (let i = 0; i < 60; i++) {
    if (isBusiness(p.y, p.m, p.d, holidays)) {
      const start = Math.max(fromMin, FR_DAY_START_MIN);
      if (start < FR_DAY_END_MIN) {
        if (left <= FR_DAY_END_MIN - start) return madridAt(p.y, p.m, p.d, start + left);
        left -= FR_DAY_END_MIN - start;
      }
    }
    const n = new Date(Date.UTC(p.y, p.m, p.d + 1));
    p = { y: n.getUTCFullYear(), m: n.getUTCMonth(), d: n.getUTCDate(), dow: n.getUTCDay(), min: 0 };
    fromMin = 0;
  }
  return madridAt(p.y, p.m, p.d, FR_DAY_END_MIN);
}

/** «… antes de las 13:00»: el siguiente día hábil tras el pago, a las 13:00 Madrid. */
export function nextBusinessDayAt13(from: Date, holidays: ReadonlySet<string> = new Set()): Date {
  const n = nextBusinessDay(madridParts(from), holidays);
  return madridAt(n.y, n.m, n.d, FR_NEXT_DAY_MIN);
}

/** Fecha límite FR al pagar, con la misma regla desde paidAt: 1-2 hojas en total → L-V 9-15 +4 h hábiles, si no siguiente día hábil 13:00. null = regla por defecto. */
export function frDueDate(paidAt: Date, total: number | null, holidays: ReadonlySet<string> = new Set()): Date | null {
  if (total === null || !(total > 0) || total > FR_SHORT_MAX_PAGES) return null;
  const p = madridParts(paidAt);
  if (isBusiness(p.y, p.m, p.d, holidays) && p.min >= FR_DAY_START_MIN && p.min < FR_HOURS_CUTOFF_MIN) return addFrBusinessHours(paidAt, 4, holidays);
  return nextBusinessDayAt13(paidAt, holidays);
}

/** Pedido de un presupuesto FR con plazo por horas: fecha límite desde el pago (no desde el texto congelado).
 *  Las líneas acotan las hojas (cada documento ≥1 hoja): con más de 2, regla por defecto. */
export function frShortDueDate(o: { term: string | null | undefined; sourceLang: string | null | undefined; targetLang: string | null | undefined; lineQuantities: number[]; paidAt: Date; horasOn: boolean; holidays?: ReadonlySet<string> }): Date | null {
  const pair = `${String(o.sourceLang || "").toLowerCase()}-${String(o.targetLang || "").toLowerCase()}`;
  if (!o.horasOn || (pair !== "fr-es" && pair !== "es-fr") || !isFrHoursTerm(o.term)) return null;
  const docs = o.lineQuantities.reduce((a, q) => a + (Number(q) || 1), 0);
  return frDueDate(o.paidAt, docs > 0 ? docs : null, o.holidays);
}

/** Medianoche (Madrid) del día de `now`: inicio del cupo diario. */
export function madridDayStart(now: Date): Date {
  const p = madridParts(now);
  return madridAt(p.y, p.m, p.d, 0);
}

/** Cupo diario del francés automático: null = cabe; si no, el motivo del borrador. */
export function frAutoCapReason(sentToday: number, cap: number = FR_AUTO_DAILY_CAP): string | null {
  return sentToday >= cap ? `cupo diario de ${cap} presupuestos FR automáticos alcanzado (${sentToday} hoy)` : null;
}
