// lib/pricing-engine/calculator.ts — Motor de cálculo de precios

import type { DocumentAnalysisResult } from "@/lib/ai/analyze-document";
import { getRate } from "./languages.ts";
import {
  getMinimum,
  getPageMinimum,
  getComplexityMultiplier,
  FRENCH_CRIMINAL_RECORD_PRICE,
  getApostilleSurcharge,
  URGENCY_MULTIPLIER,
  FR_SAME_DAY_MULTIPLIER,
} from "./rules.ts";
import { computePagePricing, APOSTILLE_EXTRA_EUR, type PagePricing } from "./page-pricing.ts";

export const VAT_RATE = 0.21;

export type Quote = {
  // Con `pagePricing` (FR/DE→ES por página, 8-oct-2026) basePrice/urgentPrice ya
  // son el precio de VENTA, no un coste: no llevan margen tiered encima
  // (clientBaseFromQuote en page-pricing.ts).
  pagePricing?: PagePricing | null;
  basePrice: number;
  urgentPrice: number;
  totalPrice: number;
  urgentTotalPrice: number;
  estimatedDaysStandard: string;
  estimatedDaysUrgent: string;
  breakdown: {
    words: number;
    ratePerWord: number;
    wordSubtotal: number;
    minimumApplied: boolean;
    minimumAmount: number;
    complexityMultiplier: number;
    apostilleSurcharge: number;
    ivaRate: number;
    ivaAmount: number;
    standardDaysMin: number;
    standardDaysMax: number;
    urgentDaysMin: number;
    urgentDaysMax: number;
  };
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

type EstimatedDays = {
  standard: string;
  urgent: string;
  standardMin: number;
  standardMax: number;
  urgentMin: number;
  urgentMax: number;
};

function pluralDias(min: number, max: number): string {
  if (min === max) return `${min} día${min === 1 ? "" : "s"} laborable${min === 1 ? "" : "s"}`;
  return `${min}-${max} días laborables`;
}

function getEstimatedDays(
  specificType: string,
  pages: number,
  estimatedWords: number,
  foreignLang?: string
): EstimatedDays {
  // Francés (Juan, 26-oct-2026): hasta 5 páginas, 1 día hábil; urgente = en el día.
  // Más páginas: plazo estándar proporcional (reglas de abajo), urgente en el día.
  if (foreignLang === "fr") {
    const rest = pages > 5 ? getEstimatedDays(specificType, pages, estimatedWords) : null;
    return {
      standard: rest ? rest.standard : "1 día hábil",
      standardMin: rest ? rest.standardMin : 1,
      standardMax: rest ? rest.standardMax : 1,
      urgent: "en el día",
      urgentMin: 0,
      urgentMax: 0,
    };
  }
  // Certificados sencillos
  if (
    [
      "birth_certificate",
      "marriage_certificate",
      "death_certificate",
      "criminal_record",
      "passport",
      "id_card",
    ].includes(specificType)
  ) {
    return {
      standard: pluralDias(1, 2), urgent: pluralDias(1, 1),
      standardMin: 1, standardMax: 2, urgentMin: 1, urgentMax: 1,
    };
  }

  // Documentos académicos
  if (["degree", "transcript"].includes(specificType)) {
    if (pages <= 2) {
      return {
        standard: pluralDias(2, 3), urgent: pluralDias(1, 1),
        standardMin: 2, standardMax: 3, urgentMin: 1, urgentMax: 1,
      };
    }
    return {
      standard: pluralDias(3, 5), urgent: pluralDias(2, 2),
      standardMin: 3, standardMax: 5, urgentMin: 2, urgentMax: 2,
    };
  }

  // Documentos legales/financieros extensos
  if (estimatedWords > 2000) {
    return {
      standard: pluralDias(5, 10), urgent: pluralDias(3, 5),
      standardMin: 5, standardMax: 10, urgentMin: 3, urgentMax: 5,
    };
  }

  // Paquetes (múltiples documentos)
  if (pages > 5) {
    return {
      standard: pluralDias(5, 7), urgent: pluralDias(3, 4),
      standardMin: 5, standardMax: 7, urgentMin: 3, urgentMax: 4,
    };
  }

  // Default
  return {
    standard: pluralDias(2, 5), urgent: pluralDias(1, 2),
    standardMin: 2, standardMax: 5, urgentMin: 1, urgentMax: 2,
  };
}

// ── Fórmula pura por métricas ───────────────────────────────────────
// Fuente única del precio base: la usa calculatePrice (sobre el análisis IA) y
// el builder de staff para RE-pricear una línea cuando cambia el idioma
// destino del expediente (sin re-analizar). foreignLang = lado no-español del
// par (resolvePriceablePair); quien llama garantiza que el par es válido.

export type PriceMetricsInput = {
  specificType: string;
  foreignLang: string;
  words: number;
  pages: number;
  complexity?: string;
  countryCode?: string | null;
  hasApostille?: boolean;
  // Precio por página: solo si el original NO está en español (inbound) y el
  // tipo es «por página». En alemán vale también ES→DE; hasTables y hasHandwriting
  // solo importan en alemán (35 € en vez de 30 €).
  inbound?: boolean;
  hasTables?: boolean;
  hasHandwriting?: boolean;
  apostilleSeparatePage?: boolean;
  bankStatementsInQuote?: number;
  category?: string | null;
};

export function computeBase(input: PriceMetricsInput): {
  basePrice: number;
  wordPrice: number;
  effectiveRate: number;
  minimum: number;
  complexityMult: number;
  apostilleSurcharge: number;
  fixedPriceApplied: boolean;
  pagePricing: PagePricing | null;
} {
  const { specificType, foreignLang, words, pages } = input;
  const rate = getRate(foreignLang);
  // El suelo efectivo es el mayor de: mínimo por tipo, mínimo por idioma y
  // suelo por página (40 €/pág, salvo certificados simples exentos).
  const minimum = Math.max(
    getMinimum(specificType, foreignLang, pages),
    getPageMinimum(specificType, pages, foreignLang)
  );
  const complexityMult = getComplexityMultiplier(input.complexity || "standard");

  // Apostille surcharge: fijo según idioma (árabe 10€, resto 25€)
  const apostilleSurcharge = input.hasApostille ? getApostilleSurcharge(foreignLang) : 0;

  // Penales franceses con formulario multilingüe UE (Bulletin n°3 de ~5 páginas):
  // el anexo distorsiona el conteo. Paquete fijo de 40 € + IVA (Juan, 7-dic-2026) hasta que
  // Juan decida otra cosa; la versión de 1-2 carillas sigue la tarifa por página.
  if (specificType === "criminal_record" && foreignLang === "fr" && pages >= 3) {
    return {
      basePrice: FRENCH_CRIMINAL_RECORD_PRICE + apostilleSurcharge,
      wordPrice: FRENCH_CRIMINAL_RECORD_PRICE,
      effectiveRate: 0, minimum, complexityMult, apostilleSurcharge, fixedPriceApplied: true, pagePricing: null,
    };
  }

  // Precio por página (FR/DE→ES, documentos «por página»): sustituye a los suelos
  // por documento, al recargo de apostilla y a la tarifa fija de Marruecos
  // (decisión Juan, 8-oct-2026).
  const pagePricing = computePagePricing({
    specificType,
    foreignLang,
    inbound: input.inbound === true,
    pages,
    hasTables: input.hasTables,
    hasHandwriting: input.hasHandwriting,
    hasApostille: input.hasApostille,
    apostilleSeparatePage: input.apostilleSeparatePage,
    bankStatementsInQuote: input.bankStatementsInQuote,
    words,
    category: input.category,
  });
  if (pagePricing) {
    return {
      basePrice: pagePricing.priceEur,
      wordPrice: pagePricing.priceEur,
      effectiveRate: 0, minimum: pagePricing.priceEur, complexityMult,
      apostilleSurcharge: pagePricing.apostille ? APOSTILLE_EXTRA_EUR : 0,
      fixedPriceApplied: true, pagePricing,
    };
  }
  const wordPrice = words * rate * complexityMult;
  return {
    basePrice: Math.max(wordPrice, minimum) + apostilleSurcharge,
    wordPrice,
    effectiveRate: rate, minimum, complexityMult, apostilleSurcharge, fixedPriceApplied: false, pagePricing: null,
  };
}

/**
 * Calcula el presupuesto a partir del análisis IA
 */
export function calculatePrice(analysis: DocumentAnalysisResult): Quote {
  const { document_type, language, document_metrics, complexity, country, requirements } = analysis;

  // Use the "foreign" language rate (non-Spanish side of the pair).
  // OJO: conserva el fallback histórico (es→unknown cae al propio "es" con
  // DEFAULT_RATE) para no romper llamadores internos (post-mortem, chat). El
  // GATE de negocio vive en los BORDES con resolvePriceablePair (languages.ts):
  // cualquier borde nuevo debe gatear ahí ANTES de mostrar/cobrar este precio
  // (presupuesto 2026-00045: es→unknown tarificado en silencio).
  const foreignLang =
    language.source === "es" && language.target && language.target !== "unknown"
      ? language.target
      : language.source;

  const {
    basePrice,
    wordPrice,
    effectiveRate,
    minimum,
    complexityMult,
    apostilleSurcharge,
    fixedPriceApplied,
    pagePricing,
  } = computeBase({
    specificType: document_type.specific_type,
    foreignLang,
    words: document_metrics.estimated_words,
    pages: document_metrics.pages,
    complexity: complexity.level,
    countryCode: country?.origin,
    hasApostille: requirements?.has_apostille,
    inbound: language.source !== "es",
    hasTables: document_metrics.has_tables,
    hasHandwriting: document_metrics.has_handwriting === true,
    apostilleSeparatePage: requirements?.apostille_separate_page === true,
    category: document_type.category,
  });

  const estimatedDays = getEstimatedDays(
    document_type.specific_type,
    document_metrics.pages,
    document_metrics.estimated_words,
    foreignLang
  );

  const roundedBase = round2(basePrice);
  const roundedUrgent = round2(basePrice * (foreignLang === "fr" ? FR_SAME_DAY_MULTIPLIER : URGENCY_MULTIPLIER));

  return {
    pagePricing,
    basePrice: roundedBase,
    urgentPrice: roundedUrgent,
    totalPrice: round2(roundedBase * (1 + VAT_RATE)),
    urgentTotalPrice: round2(roundedUrgent * (1 + VAT_RATE)),
    estimatedDaysStandard: estimatedDays.standard,
    estimatedDaysUrgent: estimatedDays.urgent,
    breakdown: {
      words: document_metrics.estimated_words,
      ratePerWord: effectiveRate,
      wordSubtotal: round2(wordPrice),
      minimumApplied: !fixedPriceApplied && wordPrice < minimum,
      minimumAmount: minimum,
      complexityMultiplier: complexityMult,
      apostilleSurcharge,
      ivaRate: VAT_RATE,
      ivaAmount: round2(roundedBase * VAT_RATE),
      standardDaysMin: estimatedDays.standardMin,
      standardDaysMax: estimatedDays.standardMax,
      urgentDaysMin: estimatedDays.urgentMin,
      urgentDaysMax: estimatedDays.urgentMax,
    },
  };
}
