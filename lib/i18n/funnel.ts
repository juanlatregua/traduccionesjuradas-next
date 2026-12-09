// lib/i18n/funnel.ts — Copias del funnel de pago (layout + checkout +
// confirmación + acciones de pago) en los 5 idiomas (es·fr·en·de·pt). Quien
// entra por la puerta en su idioma vive la promesa entera, también al pagar.
//
// El idioma NO se deriva de la ruta (/checkout no es prefijo de idioma): se lee
// de OrderSession.clientLocale (capturado en la puerta) y se normaliza con
// resolveLocale (ver getSessionLocale).

import type { Locale } from "@/lib/i18n/locales";

export type FunnelLang = Locale;

type FunnelDict = {
  layout: { eyebrow: string; title: string; subtitle: string };
  checkout: { regularizacionTitle: string; regularizacionBody: string };
  confirmation: {
    paidEyebrow: string;
    paidTitle: string;
    paidBody: (ref: string) => string;
    pendingEyebrow: string;
    pendingTitle: string;
    pendingBody: string;
    backToCheckout: string;
    toClientArea: string;
    sendDocsEmail: string;
    sendDocsWhatsapp: string;
    backHome: string;
  };
  cancelled: {
    eyebrow: string;
    title: string;
    body: string;
    refLabel: string;
    retry: string;
    restart: string;
    orQuote: string;
  };
  pay: {
    heading: string;
    referenceLabel: string;
    totalLabel: string;
    accessLabel: string;
    currentStatus: string;
    authedGoogle: string;
    guest: string;
    continueGoogle: string;
    cardTitle: string;
    redirecting: string;
    payByCard: string;
    cardError: string;
    manualTitle: string;
    beneficiary: string;
    concept: string;
    manualNote: string;
    declareBizum: string;
    declareTransfer: string;
    declaring: string;
    declareError: string;
    trust: string;
    copied: (label: string) => string;
  };
};

export const funnelT: Record<FunnelLang, FunnelDict> = {
  es: {
    layout: {
      eyebrow: "Encargo de traducción jurada",
      title: "Proceso oficial guiado",
      subtitle: "Completa los pasos en orden. El sistema conserva tu sesión y evita pagos sin documento original.",
    },
    checkout: {
      regularizacionTitle: "Tarifa especial regularización 2026 · 30 € + IVA / documento",
      regularizacionBody: "RD 316/2026: plazo de solicitud cerrado el 30 de junio de 2026, ahora en fase de subsanación de expedientes. Entrega de la traducción jurada en PDF firmado digitalmente, 24h. Métodos de pago: Bizum, tarjeta, PayPal o transferencia.",
    },
    confirmation: {
      paidEyebrow: "Pago confirmado",
      paidTitle: "Pedido recibido correctamente",
      paidBody: (ref) => `Referencia ${ref}. Te avisaremos de los siguientes hitos por SMS y email.`,
      pendingEyebrow: "Verificación en curso",
      pendingTitle: "Estamos validando tu pago",
      pendingBody: "Hemos recibido la vuelta del checkout y estamos esperando confirmación final del proveedor.",
      backToCheckout: "Volver a checkout",
      toClientArea: "Ir a área cliente",
      sendDocsEmail: "Enviar documentación por email",
      sendDocsWhatsapp: "Enviar por WhatsApp",
      backHome: "Volver al inicio",
    },
    cancelled: {
      eyebrow: "Pago cancelado",
      title: "No se ha completado el pago",
      body: "El pedido no se ha confirmado todavía. Puedes volver a intentar el pago cuando quieras.",
      refLabel: "Referencia de pedido:",
      retry: "Reintentar pago",
      restart: "Volver a calcular y pagar",
      orQuote: "O pedir presupuesto cerrado",
    },
    pay: {
      heading: "Paso 4. Pago",
      referenceLabel: "Referencia",
      totalLabel: "Total",
      accessLabel: "Acceso",
      currentStatus: "Estado actual",
      authedGoogle: "Autenticado con Google",
      guest: "Invitado",
      continueGoogle: "Continuar con Google",
      cardTitle: "Tarjeta de crédito o débito",
      redirecting: "Redirigiendo...",
      payByCard: "Pagar con tarjeta",
      cardError: "No se pudo iniciar pago con tarjeta.",
      manualTitle: "Transferencia, Bizum o PayPal",
      beneficiary: "Beneficiario",
      concept: "Concepto",
      manualNote: "Los métodos manuales no marcan pago automático inmediato. Se revisan y se notifican por SMS y email.",
      declareBizum: "Ya he pagado por Bizum",
      declareTransfer: "Ya he pagado por transferencia",
      declaring: "Registrando…",
      declareError: "No se pudo registrar el aviso de pago.",
      trust: "Pago seguro · factura con IVA · traductor jurado acreditado por el MAEC · HBTJ Consultores Lingüísticos S.L.",
      copied: (label) => `Copiado: ${label}`,
    },
  },
  fr: {
    layout: {
      eyebrow: "Commande de traduction assermentée",
      title: "Démarche officielle guidée",
      subtitle: "Suivez les étapes dans l'ordre. Le système conserve votre session et empêche tout paiement sans document original.",
    },
    checkout: {
      regularizacionTitle: "Tarif spécial régularisation 2026 · 30 € HT / document",
      regularizacionBody: "Délai du dossier : 30 juin 2026 (RD 316/2026). Livraison de la traduction assermentée en PDF signé numériquement, 24h. Moyens de paiement : Bizum, carte, PayPal ou virement.",
    },
    confirmation: {
      paidEyebrow: "Paiement confirmé",
      paidTitle: "Commande bien reçue",
      paidBody: (ref) => `Référence ${ref}. Nous vous informerons des prochaines étapes par SMS et e-mail.`,
      pendingEyebrow: "Vérification en cours",
      pendingTitle: "Nous validons votre paiement",
      pendingBody: "Nous avons reçu le retour du paiement et attendons la confirmation finale du prestataire.",
      backToCheckout: "Retour au paiement",
      toClientArea: "Accéder à l'espace client",
      sendDocsEmail: "Envoyer les documents par e-mail",
      sendDocsWhatsapp: "Envoyer par WhatsApp",
      backHome: "Retour à l'accueil",
    },
    cancelled: {
      eyebrow: "Paiement annulé",
      title: "Le paiement n'a pas été finalisé",
      body: "La commande n'est pas encore confirmée. Vous pouvez reprendre le paiement quand vous le souhaitez.",
      refLabel: "Référence de commande :",
      retry: "Réessayer le paiement",
      restart: "Recalculer et payer",
      orQuote: "Ou demander un devis ferme",
    },
    pay: {
      heading: "Étape 4. Paiement",
      referenceLabel: "Référence",
      totalLabel: "Total",
      accessLabel: "Accès",
      currentStatus: "Statut actuel",
      authedGoogle: "Authentifié avec Google",
      guest: "Invité",
      continueGoogle: "Continuer avec Google",
      cardTitle: "Carte de crédit ou de débit",
      redirecting: "Redirection...",
      payByCard: "Payer par carte",
      cardError: "Impossible de lancer le paiement par carte.",
      manualTitle: "Virement, Bizum ou PayPal",
      beneficiary: "Bénéficiaire",
      concept: "Motif",
      manualNote: "Les moyens manuels ne valident pas le paiement immédiatement. Ils sont vérifiés et confirmés par SMS et e-mail.",
      declareBizum: "J'ai payé par Bizum",
      declareTransfer: "J'ai payé par virement",
      declaring: "Enregistrement…",
      declareError: "Impossible d'enregistrer votre avis de paiement.",
      trust: "Paiement sécurisé · facture avec TVA · traducteur assermenté accrédité par le MAEC · HBTJ Consultores Lingüísticos S.L.",
      copied: (label) => `Copié : ${label}`,
    },
  },
  en: {
    layout: {
      eyebrow: "Sworn translation order",
      title: "Guided official process",
      subtitle: "Complete the steps in order. The system keeps your session and prevents payments without the original document.",
    },
    checkout: {
      regularizacionTitle: "Special 2026 regularisation rate · €30 + VAT / document",
      regularizacionBody: "File deadline: 30 June 2026 (RD 316/2026). Sworn translation delivered as a digitally signed PDF, 24h. Payment methods: Bizum, card, PayPal or bank transfer.",
    },
    confirmation: {
      paidEyebrow: "Payment confirmed",
      paidTitle: "Order received successfully",
      paidBody: (ref) => `Reference ${ref}. We'll notify you of the next milestones by SMS and email.`,
      pendingEyebrow: "Verification in progress",
      pendingTitle: "We're validating your payment",
      pendingBody: "We've received the return from checkout and are awaiting final confirmation from the provider.",
      backToCheckout: "Back to checkout",
      toClientArea: "Go to client area",
      sendDocsEmail: "Send documents by email",
      sendDocsWhatsapp: "Send via WhatsApp",
      backHome: "Back to home",
    },
    cancelled: {
      eyebrow: "Payment cancelled",
      title: "The payment wasn't completed",
      body: "The order isn't confirmed yet. You can resume the payment whenever you like.",
      refLabel: "Order reference:",
      retry: "Retry payment",
      restart: "Recalculate and pay",
      orQuote: "Or request a firm quote",
    },
    pay: {
      heading: "Step 4. Payment",
      referenceLabel: "Reference",
      totalLabel: "Total",
      accessLabel: "Access",
      currentStatus: "Current status",
      authedGoogle: "Signed in with Google",
      guest: "Guest",
      continueGoogle: "Continue with Google",
      cardTitle: "Credit or debit card",
      redirecting: "Redirecting...",
      payByCard: "Pay by card",
      cardError: "We couldn't start the card payment.",
      manualTitle: "Bank transfer, Bizum or PayPal",
      beneficiary: "Beneficiary",
      concept: "Reference",
      manualNote: "Manual methods don't mark payment automatically. They're reviewed and confirmed by SMS and email.",
      declareBizum: "I've paid by Bizum",
      declareTransfer: "I've paid by bank transfer",
      declaring: "Saving…",
      declareError: "Could not register your payment notice.",
      trust: "Secure payment · invoice with VAT · sworn translator accredited by the MAEC · HBTJ Consultores Lingüísticos S.L.",
      copied: (label) => `Copied: ${label}`,
    },
  },
  de: {
    layout: {
      eyebrow: "Auftrag für beglaubigte Übersetzung",
      title: "Geführter offizieller Ablauf",
      subtitle: "Führen Sie die Schritte der Reihe nach aus. Das System bewahrt Ihre Sitzung und verhindert Zahlungen ohne Originaldokument.",
    },
    checkout: {
      regularizacionTitle: "Sondertarif Regularisierung 2026 · 30 € zzgl. MwSt. / Dokument",
      regularizacionBody: "Frist der Akte: 30. Juni 2026 (RD 316/2026). Lieferung der beglaubigten Übersetzung als digital signiertes PDF, 24 Std. Zahlungsmethoden: Bizum, Karte, PayPal oder Überweisung.",
    },
    confirmation: {
      paidEyebrow: "Zahlung bestätigt",
      paidTitle: "Bestellung erfolgreich erhalten",
      paidBody: (ref) => `Referenz ${ref}. Wir informieren Sie über die nächsten Schritte per SMS und E-Mail.`,
      pendingEyebrow: "Überprüfung läuft",
      pendingTitle: "Wir prüfen Ihre Zahlung",
      pendingBody: "Wir haben die Rückmeldung vom Checkout erhalten und warten auf die endgültige Bestätigung des Anbieters.",
      backToCheckout: "Zurück zum Checkout",
      toClientArea: "Zum Kundenbereich",
      sendDocsEmail: "Dokumente per E-Mail senden",
      sendDocsWhatsapp: "Per WhatsApp senden",
      backHome: "Zur Startseite",
    },
    cancelled: {
      eyebrow: "Zahlung abgebrochen",
      title: "Die Zahlung wurde nicht abgeschlossen",
      body: "Die Bestellung ist noch nicht bestätigt. Sie können die Zahlung jederzeit fortsetzen.",
      refLabel: "Bestellreferenz:",
      retry: "Zahlung erneut versuchen",
      restart: "Neu berechnen und zahlen",
      orQuote: "Oder ein festes Angebot anfordern",
    },
    pay: {
      heading: "Schritt 4. Zahlung",
      referenceLabel: "Referenz",
      totalLabel: "Gesamt",
      accessLabel: "Zugang",
      currentStatus: "Aktueller Status",
      authedGoogle: "Mit Google angemeldet",
      guest: "Gast",
      continueGoogle: "Mit Google fortfahren",
      cardTitle: "Kredit- oder Debitkarte",
      redirecting: "Weiterleitung...",
      payByCard: "Mit Karte zahlen",
      cardError: "Kartenzahlung konnte nicht gestartet werden.",
      manualTitle: "Überweisung, Bizum oder PayPal",
      beneficiary: "Empfänger",
      concept: "Verwendungszweck",
      manualNote: "Manuelle Methoden markieren die Zahlung nicht automatisch. Sie werden geprüft und per SMS und E-Mail bestätigt.",
      declareBizum: "Ich habe per Bizum bezahlt",
      declareTransfer: "Ich habe per Überweisung bezahlt",
      declaring: "Wird gespeichert…",
      declareError: "Zahlungshinweis konnte nicht registriert werden.",
      trust: "Sichere Zahlung · Rechnung mit MwSt. · vom MAEC ermächtigter vereidigter Übersetzer · HBTJ Consultores Lingüísticos S.L.",
      copied: (label) => `Kopiert: ${label}`,
    },
  },
  pt: {
    layout: {
      eyebrow: "Encomenda de tradução certificada",
      title: "Processo oficial guiado",
      subtitle: "Conclua os passos por ordem. O sistema conserva a sua sessão e evita pagamentos sem documento original.",
    },
    checkout: {
      regularizacionTitle: "Tarifa especial regularização 2026 · 30 € + IVA / documento",
      regularizacionBody: "Prazo do processo: 30 de junho de 2026 (RD 316/2026). Entrega da tradução certificada em PDF assinado digitalmente, 24h. Métodos de pagamento: Bizum, cartão, PayPal ou transferência.",
    },
    confirmation: {
      paidEyebrow: "Pagamento confirmado",
      paidTitle: "Pedido recebido com sucesso",
      paidBody: (ref) => `Referência ${ref}. Avisaremos dos próximos passos por SMS e email.`,
      pendingEyebrow: "Verificação em curso",
      pendingTitle: "Estamos a validar o seu pagamento",
      pendingBody: "Recebemos o retorno do checkout e aguardamos a confirmação final do fornecedor.",
      backToCheckout: "Voltar ao checkout",
      toClientArea: "Ir para a área de cliente",
      sendDocsEmail: "Enviar documentos por email",
      sendDocsWhatsapp: "Enviar por WhatsApp",
      backHome: "Voltar ao início",
    },
    cancelled: {
      eyebrow: "Pagamento cancelado",
      title: "O pagamento não foi concluído",
      body: "O pedido ainda não está confirmado. Pode retomar o pagamento quando quiser.",
      refLabel: "Referência do pedido:",
      retry: "Tentar pagar novamente",
      restart: "Voltar a calcular e pagar",
      orQuote: "Ou pedir um orçamento fechado",
    },
    pay: {
      heading: "Passo 4. Pagamento",
      referenceLabel: "Referência",
      totalLabel: "Total",
      accessLabel: "Acesso",
      currentStatus: "Estado atual",
      authedGoogle: "Autenticado com Google",
      guest: "Convidado",
      continueGoogle: "Continuar com Google",
      cardTitle: "Cartão de crédito ou débito",
      redirecting: "A redirecionar...",
      payByCard: "Pagar com cartão",
      cardError: "Não foi possível iniciar o pagamento com cartão.",
      manualTitle: "Transferência, Bizum ou PayPal",
      beneficiary: "Beneficiário",
      concept: "Descrição",
      manualNote: "Os métodos manuais não marcam pagamento automático imediato. São verificados e notificados por SMS e email.",
      declareBizum: "Já paguei por Bizum",
      declareTransfer: "Já paguei por transferência",
      declaring: "A registar…",
      declareError: "Não foi possível registar o aviso de pagamento.",
      trust: "Pagamento seguro · fatura com IVA · tradutor jurado acreditado pelo MAEC · HBTJ Consultores Lingüísticos S.L.",
      copied: (label) => `Copiado: ${label}`,
    },
  },
};
