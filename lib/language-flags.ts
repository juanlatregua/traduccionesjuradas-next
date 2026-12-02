// Bandera (public/flags) por código de idioma. Compartido por el análisis IA y la agenda.
export const LANGUAGE_FLAGS: Record<string, string> = {
  fr: "/flags/fr.svg",
  en: "/flags/gb.svg",
  de: "/flags/de.svg",
  it: "/flags/it.svg",
  pt: "/flags/pt.svg",
  nl: "/flags/nl.svg",
  ar: "/flags/ma.svg",
  es: "/flags/es.svg",
  ca: "/flags/ca.svg",
  sv: "/flags/se.svg",
  no: "/flags/no.svg",
};

// "fr->es", "FR>ES", "fr-es" → ["fr", "es"]
export function splitLangPair(pair?: string | null): [string, string] | null {
  const m = /^([a-z]{2,3})\s*(?:->|→|>|-)\s*([a-z]{2,3})$/.exec(String(pair || "").trim().toLowerCase());
  return m ? [m[1], m[2]] : null;
}
