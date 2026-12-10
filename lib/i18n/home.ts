// lib/i18n/home.ts — Copys del home "banco de utilidades" (mockup aprobado),
// en los 5 idiomas (es·fr·en·de·pt). Lo consume <HomeV2 lang>. El catálogo de
// idiomas/documentos se reutiliza de nav.ts. Añadir un idioma = su columna.
//
// Regla de dos niveles: el nº 3850 (acreditación FRANCESA de Juan) solo aparece
// en es/fr. En en/de/pt la autoridad es genérica ("acreditado por el MAEC").

import type { Locale, Tr } from "@/lib/i18n/locales";
import { GOOGLE_RATING } from "@/lib/google-rating";

export type HomeLang = Locale;

const tr = (es: string, fr: string, en: string, de: string, pt: string): Tr => ({ es, fr, en, de, pt });

export type HomeStrings = {
  hero: {
    eyebrow: Tr;
    h1pre: Tr;
    h1em: Tr;
    lede: Tr;
    promise: { b: Tr; t: Tr }[];
    ratingNote: Tr;
    priceLine: Tr;
    credit: Tr;
  };
  catalog: { kicker: Tr; h2: Tr; sub: Tr; idiomas: Tr; documentos: Tr; idiomasMore: Tr; docsMore: Tr };
  founder: { quote: Tr; role: Tr };
  reviews: { kicker: Tr; h2: Tr; items: { text: Tr; who: string; date: Tr }[] };
  verify: { kicker: Tr; h2: Tr; p: Tr; cta: Tr; maecP: Tr; maecCta: Tr };
  guides: { kicker: Tr; h2: Tr; sub: Tr; more: Tr; read: Tr; items: { title: Tr; desc: Tr; href: string }[] };
  finalCta: { h2: Tr; p: Tr; primary: Tr; secondary: Tr; micro: Tr };
};

export const HOME: HomeStrings = {
  hero: {
    eyebrow: tr(
      "Banco de utilidades · traducción jurada",
      "Banque d'utilités · traduction assermentée",
      "Toolkit · sworn translation",
      "Werkzeugkasten · beglaubigte Übersetzung",
      "Caixa de ferramentas · tradução certificada"
    ),
    h1pre: tr(
      "Sube tu documento y sabes qué, cuánto y cuándo",
      "Déposez votre document à traduire. En 10 secondes, vous aurez votre",
      "Upload your document and know what, how much and when",
      "Laden Sie Ihr Dokument hoch und erfahren Sie was, wie viel und wann",
      "Envie o seu documento e saiba o quê, quanto e quando"
    ),
    h1em: tr("en 10 segundos", "devis", "in 10 seconds", "in 10 Sekunden", "em 10 segundos"),
    lede: tr(
      "No empezamos con un eslogan: empezamos resolviendo tu duda. Diagnóstico instantáneo y precio cerrado, sin compromiso.",
      "On ne commence pas par un slogan : on commence par répondre à votre question. Diagnostic instantané et prix ferme, sans engagement.",
      "We don't start with a slogan: we start by answering your question. Instant diagnosis and a fixed price, no commitment.",
      "Wir beginnen nicht mit einem Slogan, sondern mit der Antwort auf Ihre Frage. Sofortige Diagnose und Festpreis, unverbindlich.",
      "Não começamos com um slogan: começamos por responder à sua dúvida. Diagnóstico instantâneo e preço fechado, sem compromisso."
    ),
    promise: [
      {
        b: tr("Qué necesitas:", "Ce qu'il vous faut :", "What you need:", "Was Sie brauchen:", "O que precisa:"),
        t: tr(
          "te decimos si requiere jurada y con qué validez.",
          "on vous dit s'il faut une assermentée et avec quelle validité.",
          "we tell you whether it needs a sworn translation and with what validity.",
          "wir sagen Ihnen, ob eine beglaubigte Übersetzung nötig ist und mit welcher Gültigkeit.",
          "dizemos-lhe se exige tradução certificada e com que validade."
        ),
      },
      {
        b: tr("Cuánto:", "Combien :", "How much:", "Wie viel:", "Quanto:"),
        t: tr(
          "precio cerrado; francés a español, 30 € + IVA por documento de 1 página; alemán desde 40 € + IVA por documento (lo confirma el jurado en el día); italiano, portugués y neerlandés desde 45 € + IVA por documento; inglés y rumano desde 40 € + IVA. Sin sorpresas.",
          "prix ferme, 30 € HT le document d'une page (français → espagnol). Sans surprises.",
          "a fixed price before you pay: French into Spanish €30 + VAT per page, German from €40 + VAT/document, other languages from €40 + VAT/document. No surprises.",
          "Festpreis vor der Zahlung: Französisch → Spanisch 30 € zzgl. MwSt. pro einseitigem Dokument, Deutsch ab 40 € zzgl. MwSt./Dokument (am selben Tag vom Übersetzer bestätigt), Italienisch, Portugiesisch und Niederländisch ab 45 € zzgl. MwSt./Dokument, andere Sprachen ab 40 €. Keine Überraschungen.",
          "preço fechado antes de pagar: francês para espanhol 30 € + IVA por documento de 1 página, alemão desde 40 € + IVA/documento, italiano, português e neerlandês desde 45 € + IVA/documento, outros idiomas desde 40 €. Sem surpresas."
        ),
      },
      {
        b: tr("Cuándo:", "Quand :", "When:", "Wann:", "Quando:"),
        t: tr(
          "entrega en 1 día hábil en francés (hasta 5 páginas); en otros idiomas, el plazo confirmado en el presupuesto. Del pago a la descarga, no preguntas nada más.",
          "livraison en 1 jour ouvré (jusqu'à 5 pages). Du paiement au téléchargement, vous ne demandez plus rien.",
          "delivery deadline confirmed in the quote. From payment to download, there's nothing more for you to do.",
          "Lieferfrist im Angebot bestätigt. Von der Zahlung bis zum Download müssen Sie sich um nichts weiter kümmern.",
          "prazo confirmado no orçamento. Do pagamento ao download, não pergunta mais nada."
        ),
      },
    ],
    ratingNote: tr(
      `${GOOGLE_RATING.stars.toString().replace(".", ",")} · ${GOOGLE_RATING.reviews} reseñas en Google`,
      `${GOOGLE_RATING.stars.toString().replace(".", ",")} · ${GOOGLE_RATING.reviews} avis sur Google`,
      `${GOOGLE_RATING.stars} · ${GOOGLE_RATING.reviews} Google reviews`,
      `${GOOGLE_RATING.stars.toString().replace(".", ",")} · ${GOOGLE_RATING.reviews} Google-Bewertungen`,
      `${GOOGLE_RATING.stars.toString().replace(".", ",")} · ${GOOGLE_RATING.reviews} avaliações no Google`
    ),
    priceLine: tr(
      "Francés: 30 € + IVA por documento de 1 página · alemán desde 40 € + IVA por documento · italiano, portugués y neerlandés desde 45 € · 10 idiomas · francés en 1 día hábil",
      "Français : dès 30 € HT le document · 10 langues · livraison en 1 jour ouvré",
      "French: €30 + VAT per page · 10 languages · deadline confirmed in the quote",
      "Französisch: 30 € zzgl. MwSt. pro einseitigem Dokument · Deutsch ab 40 € zzgl. MwSt. pro Dokument · Italienisch, Portugiesisch, Niederländisch ab 45 € · 10 Sprachen · Frist im Angebot bestätigt",
      "Francês: 30 € + IVA por documento de 1 página · alemão desde 40 € + IVA por documento · italiano, português e neerlandês desde 45 € · 10 idiomas · prazo confirmado no orçamento"
    ),
    credit: tr(
      "Traductores jurados acreditados por el MAEC · PDF firmado con validez oficial. Especialistas en francés (Juan Silva, nº 3850).",
      "Traducteurs assermentés accrédités par le MAEC · PDF signé ayant valeur officielle. Spécialistes du français (Juan Silva, n° 3850).",
      "Sworn translators accredited by Spain's Ministry of Foreign Affairs (MAEC) · officially valid signed PDF.",
      "Vom spanischen Außenministerium (MAEC) ermächtigte vereidigte Übersetzer · amtlich gültiges, signiertes PDF.",
      "Tradutores jurados acreditados pelo Ministério dos Negócios Estrangeiros de Espanha (MAEC) · PDF assinado com validade oficial."
    ),
  },
  catalog: {
    kicker: tr(
      "El catálogo, ordenado por iconos",
      "Le catalogue, classé par icônes",
      "The catalogue, organised by icons",
      "Der Katalog, nach Symbolen geordnet",
      "O catálogo, organizado por ícones"
    ),
    h2: tr("Idiomas y documentos", "Langues et documents", "Languages and documents", "Sprachen und Dokumente", "Idiomas e documentos"),
    sub: tr(
      "Especialistas en francés ↔ español, con 9 idiomas más y los documentos oficiales más frecuentes.",
      "Spécialistes du français ↔ espagnol, avec 9 langues de plus et les documents officiels les plus fréquents.",
      "Specialists in French ↔ Spanish, plus 9 more languages and the most common official documents.",
      "Spezialisten für Französisch ↔ Spanisch, plus 9 weitere Sprachen und die häufigsten amtlichen Dokumente.",
      "Especialistas em francês ↔ espanhol, com mais 9 idiomas e os documentos oficiais mais frequentes."
    ),
    idiomas: tr("Idiomas", "Langues", "Languages", "Sprachen", "Idiomas"),
    documentos: tr("Documentos oficiales", "Documents officiels", "Official documents", "Amtliche Dokumente", "Documentos oficiais"),
    idiomasMore: tr("Ver todos los idiomas →", "Voir toutes les langues →", "See all languages →", "Alle Sprachen ansehen →", "Ver todos os idiomas →"),
    docsMore: tr("Ver todos los documentos →", "Voir tous les documents →", "See all documents →", "Alle Dokumente ansehen →", "Ver todos os documentos →"),
  },
  founder: {
    quote: tr(
      "Detrás de cada jurada hay un nombre y un número de acreditación. El mío. Por eso no recibes un formulario frío, sino la certeza de que tu documento tendrá validez oficial.",
      "Derrière chaque traduction assermentée, il y a un nom et un numéro d'accréditation. Le mien. Vous ne recevez pas un formulaire froid, mais la certitude que votre document aura une validité officielle.",
      "Every sworn translation is signed by an official sworn translator appointed by the Spanish Ministry of Foreign Affairs. That's why you don't get a cold form, but the certainty that your document will be officially valid.",
      "Jede beglaubigte Übersetzung wird von einem vom spanischen Außenministerium ernannten vereidigten Übersetzer unterzeichnet. Deshalb erhalten Sie kein kaltes Formular, sondern die Gewissheit, dass Ihr Dokument amtlich gültig ist.",
      "Cada tradução certificada é assinada por um tradutor jurado nomeado pelo Ministério dos Negócios Estrangeiros de Espanha. Por isso não recebe um formulário frio, mas a certeza de que o seu documento terá validade oficial."
    ),
    role: tr(
      "Juan Silva · Traductor jurado de francés · MAEC nº 3850 · HBTJ Consultores Lingüísticos S.L.",
      "Juan Silva · Traducteur assermenté de français · MAEC n° 3850 · HBTJ Consultores Lingüísticos S.L.",
      "Juan Silva Moreno · Project manager · HBTJ Consultores Lingüísticos S.L.",
      "Juan Silva Moreno · Projektleiter · HBTJ Consultores Lingüísticos S.L.",
      "Juan Silva Moreno · Gestor de projetos · HBTJ Consultores Lingüísticos S.L."
    ),
  },
  reviews: {
    kicker: tr("Clientes reales", "Clients réels", "Real clients", "Echte Kunden", "Clientes reais"),
    h2: tr(
      "Confían en nosotros para lo que importa",
      "Ils nous font confiance pour ce qui compte",
      "They trust us with what matters",
      "Sie vertrauen uns bei dem, was zählt",
      "Confiam em nós para o que importa"
    ),
    items: [
      {
        text: tr(
          "¡Perfecto! El proceso fue muy fluido y el tiempo de espera, más que razonable. ¡Lo recomiendo!",
          "Parfait ! Le processus a été très fluide et le délai d'attente plus que raisonnable. Je recommande !",
          "Perfect! The process was very smooth and the waiting time more than reasonable. I recommend it!",
          "Perfekt! Der Ablauf war sehr reibungslos und die Wartezeit mehr als angemessen. Sehr empfehlenswert!",
          "Perfeito! O processo foi muito fluido e o tempo de espera, mais do que razoável. Recomendo!"
        ),
        who: "Yannick T.",
        date: tr("octubre 2026", "octobre 2026", "October 2026", "Oktober 2026", "outubro de 2026"),
      },
      {
        text: tr(
          "Excelente servicio, rapidez y buena respuesta.",
          "Excellent service, rapidité et bonne réactivité.",
          "Excellent service, fast and responsive.",
          "Ausgezeichneter Service, schnell und reaktionsschnell.",
          "Excelente serviço, rapidez e boa resposta."
        ),
        who: "Anaïs A.",
        date: tr("marzo 2026", "mars 2026", "March 2026", "März 2026", "março de 2026"),
      },
      {
        text: tr(
          "Buen trabajo, bien hecho y a tiempo.",
          "Bon travail, bien fait et dans les délais.",
          "Good job, well done and on time.",
          "Gute Arbeit, gut gemacht und pünktlich.",
          "Bom trabalho, bem feito e a tempo."
        ),
        who: "Yassine E.",
        date: tr("abril 2026", "avril 2026", "April 2026", "April 2026", "abril de 2026"),
      },
    ],
  },
  verify: {
    kicker: tr("Seguridad", "Sécurité", "Security", "Sicherheit", "Segurança"),
    h2: tr(
      "¿Cómo sé que mi traducción jurada es auténtica?",
      "Comment savoir si ma traduction assermentée est authentique ?",
      "How do I know my sworn translation is genuine?",
      "Woher weiß ich, dass meine beglaubigte Übersetzung echt ist?",
      "Como sei que a minha tradução certificada é autêntica?"
    ),
    p: tr(
      "La traducción en PDF lleva firma electrónica cualificada. Puedes comprobar su validez tú mismo, sin depender de nosotros, en valide.redsara.es, el servicio del Gobierno de España.",
      "La traduction en PDF porte une signature électronique qualifiée. Vous pouvez vérifier sa validité vous-même, sans dépendre de nous, sur valide.redsara.es, le service du gouvernement espagnol.",
      "The PDF translation carries a qualified electronic signature. You can check its validity yourself, without relying on us, at valide.redsara.es, the Spanish Government service.",
      "Die PDF-Übersetzung trägt eine qualifizierte elektronische Signatur. Die Gültigkeit können Sie selbst und unabhängig von uns unter valide.redsara.es prüfen, dem Dienst der spanischen Regierung.",
      "A tradução em PDF tem assinatura eletrónica qualificada. Pode verificar a sua validade sozinho, sem depender de nós, em valide.redsara.es, o serviço do Governo de Espanha."
    ),
    maecP: tr(
      "Y el nombramiento también: busca a Juan Silva Moreno, traductor jurado de francés n.º 3850, en el registro oficial del Ministerio de Asuntos Exteriores.",
      "La nomination aussi : recherchez Juan Silva Moreno, traducteur assermenté de français n° 3850, dans le registre officiel du ministère espagnol des Affaires étrangères.",
      "Appointments can be checked too, in the official register of the Spanish Ministry of Foreign Affairs.",
      "Auch die Ermächtigung lässt sich prüfen: im offiziellen Register des spanischen Außenministeriums.",
      "A nomeação também se pode verificar, no registo oficial do Ministério dos Negócios Estrangeiros de Espanha."
    ),
    maecCta: tr("Ir al buscador del Ministerio", "Aller au registre du ministère", "Go to the Ministry's register", "Zum Register des Ministeriums", "Ir ao registo do Ministério"),
    cta: tr("Cómo comprobarlo paso a paso", "Comment la vérifier (guide en espagnol)", "How to check it (guide in Spanish)", "So prüfen Sie es (Anleitung auf Spanisch)", "Como verificar (guia em espanhol)"),
  },
  guides: {
    kicker: tr("Guías verificadas · citables", "Guides vérifiés · citables", "Verified guides · citable", "Geprüfte Leitfäden · zitierfähig", "Guias verificados · citáveis"),
    h2: tr(
      "Resuelve la duda antes de pedir",
      "Levez le doute avant de commander",
      "Clear up your doubts before you order",
      "Klären Sie Ihre Fragen, bevor Sie bestellen",
      "Esclareça a dúvida antes de pedir"
    ),
    sub: tr(
      "Información clara sobre apostilla, La Haya y trámites por país.",
      "Informations claires sur l'apostille, La Haye et les démarches par pays.",
      "Clear information on the apostille, the Hague Convention and procedures by country.",
      "Klare Infos zu Apostille, Haager Übereinkommen und Verfahren nach Land.",
      "Informação clara sobre apostila, Convenção de Haia e trâmites por país."
    ),
    more: tr("Ver todas las guías", "Voir tous les guides", "See all guides", "Alle Leitfäden ansehen", "Ver todos os guias"),
    read: tr("Leer guía", "Lire le guide", "Read guide", "Leitfaden lesen", "Ler guia"),
    items: [
      {
        title: tr("Documentos de Marruecos", "Documents du Maroc", "Documents from Morocco", "Dokumente aus Marokko", "Documentos de Marrocos"),
        desc: tr(
          "Apostilla, legalización y qué traducir para tus trámites en España.",
          "Apostille, légalisation et quoi traduire pour vos démarches en Espagne.",
          "Apostille, legalisation and what to translate for your procedures in Spain.",
          "Apostille, Legalisierung und was Sie für Ihre Verfahren in Spanien übersetzen lassen müssen.",
          "Apostila, legalização e o que traduzir para os seus trâmites em Espanha."
        ),
        href: "/blog/documentos-marroquies-guia-completa",
      },
      {
        title: tr("Homologar tu título", "Homologuer votre diplôme", "Recognise your degree", "Abschluss anerkennen lassen", "Reconhecer o seu diploma"),
        desc: tr(
          "Pasos para homologar un título universitario extranjero en España.",
          "Étapes pour homologuer un diplôme universitaire étranger en Espagne.",
          "Steps to have a foreign university degree recognised in Spain.",
          "Schritte zur Anerkennung eines ausländischen Hochschulabschlusses in Spanien.",
          "Passos para homologar um diploma universitário estrangeiro em Espanha."
        ),
        href: "/blog/homologacion-titulo-universitario",
      },
      {
        title: tr("Reagrupación familiar", "Regroupement familial", "Family reunification", "Familienzusammenführung", "Reagrupamento familiar"),
        desc: tr(
          "Qué documentos necesitas y cuáles deben ir con traducción jurada.",
          "Quels documents vous faut-il et lesquels doivent être traduits.",
          "Which documents you need and which require a sworn translation.",
          "Welche Dokumente Sie brauchen und welche eine beglaubigte Übersetzung erfordern.",
          "Que documentos precisa e quais exigem tradução certificada."
        ),
        href: "/blog/reagrupacion-familiar-documentos",
      },
      {
        title: tr("Qué es un traductor jurado", "Qu'est-ce qu'un traducteur assermenté", "What is a sworn translator", "Was ist ein vereidigter Übersetzer", "O que é um tradutor jurado"),
        desc: tr(
          "Quién puede firmar una traducción oficial y qué validez tiene.",
          "Qui peut signer une traduction officielle et quelle est sa validité.",
          "Who can sign an official translation and what validity it has.",
          "Wer eine amtliche Übersetzung unterschreiben darf und welche Gültigkeit sie hat.",
          "Quem pode assinar uma tradução oficial e que validade tem."
        ),
        href: "/blog/que-es-un-traductor-jurado",
      },
      {
        title: tr("Jurada vs. simple", "Assermentée ou simple", "Sworn vs. standard", "Beglaubigt oder einfach", "Certificada vs. simples"),
        desc: tr(
          "Cuándo necesitas una traducción jurada y cuándo basta una simple.",
          "Quand une traduction assermentée est nécessaire et quand une simple suffit.",
          "When you need a sworn translation and when a standard one is enough.",
          "Wann Sie eine beglaubigte Übersetzung brauchen und wann eine einfache reicht.",
          "Quando precisa de uma tradução certificada e quando basta uma simples."
        ),
        href: "/blog/diferencia-traduccion-jurada-oficial-simple",
      },
    ],
  },
  finalCta: {
    h2: tr(
      "Tu documento. Diagnóstico en 10 s. Jurada en 1 día hábil (francés).",
      "Votre document. Diagnostic en 10 s. Assermentée en 1 jour ouvré.",
      "Your document. Diagnosis in 10 s. Sworn translation with the deadline in your quote.",
      "Ihr Dokument. Diagnose in 10 Sekunden. Beglaubigte Übersetzung mit Frist im Angebot.",
      "O seu documento. Diagnóstico em 10 s. Tradução certificada com prazo no orçamento."
    ),
    p: tr(
      "Sube tu documento y deja de adivinar. Te decimos qué necesitas, cuánto cuesta y cuándo lo tienes — y desde el pago hasta la descarga no vuelves a preguntar nada.",
      "Déposez votre document et arrêtez de deviner. On vous dit ce qu'il vous faut, le prix et le délai — et du paiement au téléchargement, vous ne demandez plus rien.",
      "Upload your document and stop guessing. We tell you what you need, the price and the delivery date — and from payment to download, there's nothing more for you to do.",
      "Laden Sie Ihr Dokument hoch und hören Sie auf zu raten. Wir sagen Ihnen, was Sie brauchen, den Preis und den Liefertermin — und von der Zahlung bis zum Download müssen Sie sich um nichts weiter kümmern.",
      "Envie o seu documento e deixe de adivinhar. Dizemos-lhe o que precisa, quanto custa e quando o tem — e do pagamento ao download não volta a perguntar nada."
    ),
    primary: tr("Subir y diagnosticar", "Déposer et diagnostiquer", "Upload and diagnose", "Hochladen und diagnostizieren", "Enviar e diagnosticar"),
    secondary: tr("Ver utilidades", "Voir les utilités", "See the toolkit", "Werkzeuge ansehen", "Ver ferramentas"),
    micro: tr(
      "Pago seguro · traducción jurada de francés: 30 € + IVA por documento de 1 página, o desde 40 € + IVA por documento (alemán) / desde 45 € + IVA por documento (italiano, portugués, neerlandés) / desde 40 € + IVA (inglés, rumano) · sin compromiso",
      "Paiement sécurisé · prix ferme : 30 € HT le document d'une page (français → espagnol) · sans engagement",
      "Secure payment · fixed price: French into Spanish €30 + VAT per page, German from €40 + VAT/document, other languages from €40 + VAT/document · no commitment",
      "Sichere Zahlung · Festpreis: Französisch → Spanisch 30 € zzgl. MwSt. pro einseitigem Dokument, Deutsch und andere Sprachen ab 40 € zzgl. MwSt./Dokument · unverbindlich",
      "Pagamento seguro · preço fechado: francês para espanhol 30 € + IVA por documento de 1 página, alemão desde 40 € + IVA/documento, italiano, português e neerlandês desde 45 € + IVA/documento, outros idiomas desde 40 € · sem compromisso"
    ),
  },
};
