// lib/pricing-engine/rules.ts — Reglas de negocio (mínimos, urgencias, descuentos)

export const MINIMUM_BY_TYPE: Record<string, number> = {
  birth_certificate: 42,
  marriage_certificate: 42,
  death_certificate: 42,
  criminal_record: 42,
  passport: 35,
  id_card: 45,
  divorce_decree: 55,
  degree: 50,
  transcript: 55,
  apostille: 20,
  contract: 60,
  power_of_attorney: 55,
  company_registration: 60,
  payslip: 35,
  medical_report: 50,
  tax_return: 50,
  other: 42,
};

export const DEFAULT_MINIMUM = 42;

// Suelos FRANCÉS (orden Juan 24-ago-2026, "necesito volumen en fr"; auditoría
// del funnel: cero autopagos por encima de 70 € y cierre real a 35-55):
// documento suelto 35 · apostillado 40 (recargo 5) · certificado de 2-3 páginas
// (libro de familia, actas pluripágina) 55. Por palabra (0,08) manda en cuanto
// supera el suelo. Los MINIMUM_BY_TYPE de arriba siguen valiendo para el resto
// de idiomas (builder del staff); el fr ya no los usa.
export const FR_MINIMUM = 35;
export const FR_MULTIPAGE_MINIMUM = 55; // 2 páginas o más
export const FR_APOSTILLE_SURCHARGE = 5; // suelto 35 + 5 = 40 apostillado

export const MINIMUM_BY_LANGUAGE: Record<string, number> = {
  en: 50,
  de: 50,
  nl: 50,
  it: 50,
  pt: 50,
  ca: 50,
  sv: 50,
  no: 50,
  ro: 50,
  ar: 55,
};

export const APOSTILLE_SURCHARGE_BY_LANGUAGE: Record<string, number> = {
  en: 15,
  de: 15,
  nl: 15,
  it: 15,
  pt: 15,
  ca: 15,
  sv: 15,
  no: 15,
  ro: 15,
  ar: 15,
};

// Suelo por página: dos páginas pesan aunque el conteo por palabra se quede
// corto. Se aplica como un mínimo más (max con los mínimos por tipo/idioma).
// Se cuenta un máximo de 2 páginas (tope 80 €) para no disparar documentos
// largos y dispersos: a partir de ahí ya manda el cálculo por palabra. Los
// certificados simples de 1 página quedan exentos (tienen su mínimo propio).
export const PAGE_MINIMUM_PER_PAGE = 40;
export const PAGE_MINIMUM_MAX_PAGES = 2;

const PAGE_MINIMUM_EXEMPT_TYPES = new Set([
  "birth_certificate",
  "marriage_certificate",
  "death_certificate",
  "criminal_record",
  "passport",
  "id_card",
  "apostille",
]);

export function getPageMinimum(specificType: string, pages: number, langCode?: string): number {
  // El francés tiene su propio suelo plurpágina (FR_MULTIPAGE_MINIMUM, 55 €) —
  // el 40 €/pág le pondría 80 € a un libro de familia y mata el volumen.
  if (langCode === "fr") return 0;
  if (PAGE_MINIMUM_EXEMPT_TYPES.has(specificType)) return 0;
  const billablePages = Math.min(PAGE_MINIMUM_MAX_PAGES, Math.max(1, Math.floor(pages || 1)));
  return PAGE_MINIMUM_PER_PAGE * billablePages;
}

export const URGENCY_MULTIPLIER = 1.25; // +25%
// Francés (lo traduce Juan, regla 26-oct-2026): urgente = entrega en el día, +40 %.
export const FR_SAME_DAY_MULTIPLIER = 1.4;

export const COMPLEXITY_MULTIPLIER: Record<string, number> = {
  standard: 1.0,
  complex: 1.2,
  highly_complex: 1.5,
};

export const VOLUME_DISCOUNTS = [
  { threshold: 3, discount: 0.05 }, // 3+ documentos: -5%
  { threshold: 5, discount: 0.10 }, // 5+ documentos: -10%
  { threshold: 10, discount: 0.15 }, // 10+ documentos: -15%
];

// Penales franceses (Bulletin n°3): el formulario multilingüe UE infla el conteo
// de palabras y dispara el precio. Fijamos 40 € base (Juan, 7-dic-2026).
// Pendiente del visto bueno de Juan para pasarlo a tarifa por página (5 págs = 150 €).
export const FRENCH_CRIMINAL_RECORD_PRICE = 40; // Juan, 7-dic-2026 (antes 61,98)

export const APOSTILLE_SURCHARGE = 25;

export function getMinimum(specificType: string, langCode?: string, pages?: number): number {
  if (langCode === "fr") {
    return (pages || 1) >= 2 ? FR_MULTIPAGE_MINIMUM : FR_MINIMUM;
  }
  const typeMin = MINIMUM_BY_TYPE[specificType] || DEFAULT_MINIMUM;
  const langMin = langCode ? MINIMUM_BY_LANGUAGE[langCode] ?? 0 : 0;
  return Math.max(typeMin, langMin);
}

export function getApostilleSurcharge(langCode?: string): number {
  if (langCode === "fr") return FR_APOSTILLE_SURCHARGE;
  if (langCode && APOSTILLE_SURCHARGE_BY_LANGUAGE[langCode] !== undefined) {
    return APOSTILLE_SURCHARGE_BY_LANGUAGE[langCode];
  }
  return APOSTILLE_SURCHARGE;
}

export function getComplexityMultiplier(level: string): number {
  return COMPLEXITY_MULTIPLIER[level] || 1.0;
}

export function getVolumeDiscount(documentCount: number): number {
  let discount = 0;
  for (const tier of VOLUME_DISCOUNTS) {
    if (documentCount >= tier.threshold) {
      discount = tier.discount;
    }
  }
  return discount;
}
