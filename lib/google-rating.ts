// actualizar a mano cuando cambie la ficha de Google
export const GOOGLE_RATING = { stars: 4.9, reviews: 59 } as const;

const REVIEWS_WORD: Record<string, string> = {
  es: "reseñas en Google",
  en: "Google reviews",
  fr: "avis sur Google",
  pt: "avaliações no Google",
  it: "recensioni su Google",
  de: "Google-Bewertungen",
};

/** «4,9 ★ · 59 reseñas en Google»; en el PDF (sin ★ en WinAnsi) «4,9/5 · 59 …». */
export function googleRatingLine(lang: string | null | undefined, opts: { pdf?: boolean } = {}): string {
  const l = String(lang || "es").trim().toLowerCase().slice(0, 2);
  const key = l in REVIEWS_WORD ? l : "en";
  const stars = key === "en" ? String(GOOGLE_RATING.stars) : String(GOOGLE_RATING.stars).replace(".", ",");
  return `${stars}${opts.pdf ? "/5" : " ★"} · ${GOOGLE_RATING.reviews} ${REVIEWS_WORD[key]}`;
}
