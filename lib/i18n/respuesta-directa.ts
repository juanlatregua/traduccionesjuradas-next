import type { Locale } from "@/lib/i18n/locales";

export const PORTADAS_UPDATED = "2026-10-08";

export const MAEC_TRADUCTORES_URL =
  "https://www.exteriores.gob.es/es/ServiciosAlCiudadano/Paginas/Traductores-Interpretes-Jurados.aspx";

type RespuestaDirecta = {
  lead: string;
  updated: string;
  head: [string, string, string];
  rows: [string, string, string][];
  source: string;
};

export const RESPUESTA_DIRECTA: Record<Exclude<Locale, "es">, RespuestaDirecta> = {
  fr: {
    lead: "Une traduction assermentée est la traduction officielle d'un document, signée et cachetée par un traducteur assermenté habilité par le Ministère espagnol des Affaires étrangères (MAEC), avec valeur officielle devant les administrations et tribunaux espagnols. Pour le français-espagnol, elle est réalisée par Juan Silva Moreno, traducteur assermenté MAEC n° 3850 : 30 € HT le document d'une page et 40 € HT deux pages (actes, certificats, diplômes, casier), +5 € si le document est apostillé ; pour l'allemand-espagnol, le prix ferme est confirmé dans le devis, en général le jour même, à partir de 40 € HT par document. Livraison en 24 h (1 à 2 pages) ou 48 h (3 pages ou plus) à compter du paiement. Pour les autres langues, le prix et le délai fermes sont confirmés dans le devis, en général le jour même.",
    updated: "Mis à jour le",
    head: ["Document", "Prix HT", "Délai"],
    rows: [
      ["Français → espagnol, par document (acte, certificat, diplôme, casier…)", "30 € (1 page) · 40 € (2 pages) · +5 € si apostillé", "24 h (1-2 p.) · 48 h (3 p. ou plus)"],
      ["Espagnol → français, 1 page", "à partir de 35 €", "24 h"],
      ["Espagnol → français, 2 pages ou plus", "à partir de 55 €", "24 h"],
      ["Contrats, actes notariés et textes longs en français", "au mot, minimum 35 €", "48 h"],
      ["Allemand, par document", "à partir de 40 € HT / document", "confirmé dans le devis"],
      ["Italien, portugais et néerlandais, par document", "à partir de 45 € HT / document", "confirmé dans le devis"],
      ["Autres langues (anglais, roumain…) et textes longs", "à partir de 40 € / document", "confirmé dans le devis"],
    ],
    source: "Source : MAEC, traducteurs-interprètes jurés",
  },
  en: {
    lead: "A sworn translation is the official translation of a document, signed and stamped by a sworn translator authorised by Spain's Ministry of Foreign Affairs (MAEC), and it has official status before Spanish administrative and judicial bodies. French → Spanish costs €30 + VAT per page of the original (certificates, records, degrees, criminal records), +€5 if apostilled, delivered in 24 h (1–2 pages) or 48 h (3+ pages) from payment. For German the sworn translator confirms a fixed price and deadline in the quote, usually the same day, from €40 + VAT per document; for Italian, Portuguese and Dutch from €45 + VAT per document, and for English and other languages from €40 + VAT.",
    updated: "Updated",
    head: ["Document", "Price excl. VAT", "Turnaround"],
    rows: [
      ["German ↔ Spanish, per document", "from €40 + VAT", "confirmed in the quote"],
      ["Italian, Portuguese, Dutch ↔ Spanish, per document", "from €45 + VAT", "confirmed in the quote"],
      ["English, Romanian… ↔ Spanish, per document", "from €40", "confirmed in the quote"],
      ["French → Spanish, per page (certificate, record, degree, apostille…)", "€30 per page · +€5 if apostilled", "24 h (1–2 p.) · 48 h (3+ p.)"],
      ["Spanish → French, 1 page", "from €35", "24 h"],
      ["Spanish → French, 2+ pages", "from €55", "24 h"],
      ["Contracts, deeds and long texts in French", "per word, minimum €35", "48 h"],
    ],
    source: "Source: MAEC, sworn translators and interpreters",
  },
  de: {
    lead: "Eine beglaubigte Übersetzung ist die amtliche Übersetzung eines Dokuments, unterschrieben und gestempelt von einem vom spanischen Außenministerium (MAEC) ermächtigten Übersetzer; sie hat vor spanischen Verwaltungs- und Justizbehörden amtlichen Charakter. Für Deutsch → Spanisch bestätigt der vereidigte Übersetzer den Festpreis am selben Tag, ab 40 € zzgl. MwSt. pro Dokument. Französisch → Spanisch kostet 30 € zzgl. MwSt. pro einseitigem Dokument und wird in 24 Std. (1–2 Seiten) bzw. 48 Std. (ab 3 Seiten) geliefert. Für Verträge und lange Texte sowie andere Sprachen bestätigt der Übersetzer Festpreis und Lieferzeit im Angebot, in der Regel am selben Tag, ab 40 € zzgl. MwSt. pro Dokument.",
    updated: "Aktualisiert am",
    head: ["Dokument", "Preis zzgl. MwSt.", "Lieferzeit"],
    rows: [
      ["Deutsch → Spanisch, pro Dokument (Urkunde, Zeugnis, Führungszeugnis, Apostille…)", "ab 40 € zzgl. MwSt. pro Dokument, am selben Tag bestätigt", "im Angebot bestätigt"],
      ["Französisch → Spanisch, pro Dokument (Urkunde, Zeugnis, Führungszeugnis, Apostille…)", "30 € (1 Seite) · 40 € (2 Seiten) · +5 € mit Apostille", "24 Std. (1–2 S.) · 48 Std. (ab 3 S.)"],
      ["Italienisch, Portugiesisch, Niederländisch ↔ Spanisch, pro Dokument", "ab 45 € zzgl. MwSt.", "im Angebot bestätigt"],
      ["Englisch, Rumänisch… ↔ Spanisch, pro Dokument", "ab 40 €", "im Angebot bestätigt"],
      ["Spanisch → Französisch, 1 Seite", "ab 35 €", "24 Std."],
      ["Spanisch → Französisch, ab 2 Seiten", "ab 55 €", "24 Std."],
    ],
    source: "Quelle: MAEC, vereidigte Übersetzer und Dolmetscher",
  },
  pt: {
    lead: "Uma tradução certificada é a tradução oficial de um documento, assinada e carimbada por um tradutor jurado habilitado pelo Ministério dos Negócios Estrangeiros de Espanha (MAEC), com carácter oficial perante os órgãos administrativos e judiciais espanhóis. Para português ↔ espanhol, o tradutor confirma no orçamento o preço fechado e o prazo, normalmente no mesmo dia, desde 45 € + IVA por documento. Francês → espanhol custa 30 € + IVA por documento de 1 página (40 € o de 2) (+5 € se apostilado), com entrega em 24 h (1 a 2 páginas) ou 48 h (3 ou mais páginas) após o pagamento.",
    updated: "Atualizado em",
    head: ["Documento", "Preço sem IVA", "Prazo"],
    rows: [
      ["Alemão ↔ espanhol, por documento", "desde 40 € + IVA", "confirmado no orçamento"],
      ["Italiano, português, neerlandês ↔ espanhol, por documento", "desde 45 € + IVA", "confirmado no orçamento"],
      ["Inglês, romeno… ↔ espanhol, por documento", "desde 40 €", "confirmado no orçamento"],
      ["Francês → espanhol, por documento (certidão, diploma, registo criminal, apostila…)", "30 € (1 página) · 40 € (2 páginas) · +5 € se apostilado", "24 h (1-2 p.) · 48 h (3 p. ou mais)"],
      ["Espanhol → francês, 1 página", "desde 35 €", "24 h"],
      ["Espanhol → francês, 2 ou mais páginas", "desde 55 €", "24 h"],
      ["Contratos, escrituras e textos longos em francês", "à palavra, mínimo 35 €", "48 h"],
    ],
    source: "Fonte: MAEC, tradutores e intérpretes jurados",
  },
};
