import type { Metadata } from "next";
import Link from "next/link";
import { SchemaFAQ } from "@/components/SchemaFAQ";

const TITLE = "Casier judiciaire pour l’Espagne : traduction assermentée, apostille et délais (2026)";

export const metadata: Metadata = {
  title: TITLE,
  description:
    "Casier judiciaire (Bulletin n°3) pour l’Espagne : demande gratuite en ligne, pas d’apostille France-Espagne, traduction assermentée à 30 € HT livrée en 1 jour ouvré.",
  alternates: { canonical: "https://www.traduccionesjuradas.net/fr/casier-judiciaire-espagne" },
  openGraph: {
    images: ["https://www.traduccionesjuradas.net/opengraph-image.png"],
    locale: "fr_FR",
    title: "Casier judiciaire pour l’Espagne : traduction assermentée et apostille",
  },
};

const FAQ_ITEMS = [
  {
    question: "Comment demander le casier judiciaire français (Bulletin n°3) ?",
    answer:
      "La demande se fait gratuitement en ligne sur le portail officiel casier-judiciaire.justice.gouv.fr. Si vous êtes né en France, l’extrait arrive par e-mail en 24 heures maximum ; si vous êtes né hors de France, jusqu’à 5 jours ouvrés.",
  },
  {
    question: "Faut-il une traduction assermentée du casier judiciaire pour l’Espagne ?",
    answer:
      "Cela dépend de la démarche et de l’organisme. Le formulaire multilingue standard peut parfois éviter la traduction, mais de nombreux services (Extranjería, Registro Civil, employeurs) exigent encore une traduction assermentée en espagnol. Confirmez auprès de l’organisme destinataire.",
  },
  {
    question: "Faut-il apostiller le casier judiciaire français pour l’Espagne ?",
    answer:
      "Non. Depuis le 16 février 2019, le Règlement (UE) 2016/1191 supprime l’apostille et la légalisation des documents publics, casier judiciaire compris, entre pays de l’UE, donc de la France vers l’Espagne.",
  },
  {
    question: "Combien coûte et combien de temps prend la traduction assermentée du casier judiciaire ?",
    answer:
      "Le casier judiciaire est un document court : la traduction assermentée coûte 30 € HT pour un document d’une page et est livrée en 1 jour ouvré.",
  },
];

const ETAPES = [
  ["Demandez le Bulletin n°3", "C’est le seul bulletin remis à l’intéressé : celui qu’on vous demande en Espagne pour une démarche de séjour, de nationalité, de travail ou d’études."],
  ["Pas d’apostille", "Entre la France et l’Espagne, l’apostille n’est plus nécessaire depuis le 16 février 2019. Si on vous envoie le faire apostiller, on applique la procédure des pays hors UE."],
  ["Vérifiez si la traduction est exigée", "Posez la question à l’organisme. S’il n’accepte pas le formulaire multilingue par écrit, la traduction assermentée en espagnol est la voie sûre."],
];

export default function CasierJudiciaireEspagnePage() {
  return (
    <div lang="fr">
      <SchemaFAQ id="faq-casier-judiciaire-espagne" items={FAQ_ITEMS} />
      <main className="min-h-screen bg-parchment">
        <section className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
          <p className="text-sm font-semibold uppercase tracking-wide text-bleu">Démarches en Espagne</p>
          <h1 className="mt-2 font-baskerville text-3xl font-bold text-encre sm:text-4xl">{TITLE}</h1>
          <p className="mt-4 text-lg text-sepia">
            Le <strong>casier judiciaire</strong> à présenter en Espagne est le <strong>Bulletin n°3</strong> : il se
            demande <strong>gratuitement en ligne</strong> et <strong>ne nécessite pas d’apostille</strong> (France et
            Espagne sont dans l’UE).
          </p>
          <p className="mt-3 text-lg text-sepia">
            Selon la démarche, il faut le faire traduire par un traducteur assermenté : <strong>30 € HT</strong>{" "}
            (document d’une page), livrée en <strong>1 jour ouvré</strong>.
          </p>

          <div className="mt-6 rounded-xl border border-bleu/20 bg-bleu/[0.04] p-5">
            <p className="text-sm text-encre">
              <strong>Bon à savoir.</strong> Les règles de validité sont fixées par l’organisme espagnol qui reçoit
              votre dossier (Extranjería, Registro Civil, employeur, université…). Confirmez auprès de l’organisme
              avant de commander la traduction.
            </p>
          </div>

          <h2 className="mt-10 font-baskerville text-2xl text-encre">Qu’est-ce que le Bulletin n°3 ?</h2>
          <p className="mt-3 text-sepia">Le casier judiciaire français comprend trois bulletins :</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sepia">
            <li><strong>Bulletin n°1</strong> : l’extrait complet, réservé à l’autorité judiciaire.</li>
            <li><strong>Bulletin n°2</strong> : pour certaines administrations et employeurs spécifiques.</li>
            <li><strong>Bulletin n°3</strong> : celui remis à l’intéressé, utilisé pour les démarches en Espagne.</li>
          </ul>

          <h2 className="mt-10 font-baskerville text-2xl text-encre">Comment le demander, et en combien de temps ?</h2>
          <p className="mt-3 text-sepia">
            La demande se fait sur le portail du Casier judiciaire national du ministère de la Justice :{" "}
            <a href="https://casier-judiciaire.justice.gouv.fr/" className="text-bleu underline" rel="noopener noreferrer" target="_blank">
              casier-judiciaire.justice.gouv.fr
            </a>
            . La délivrance du Bulletin n°3 est <strong>gratuite</strong>.
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sepia">
            <li>Né en France : par e-mail, <strong>24 heures</strong> maximum.</li>
            <li>Né hors de France : par e-mail, jusqu’à <strong>5 jours ouvrés</strong>.</li>
            <li>Par courrier : Casier judiciaire national, 44317 Nantes cedex 3 (réponse en environ deux semaines).</li>
          </ul>
          <p className="mt-3 text-sm text-sepia">
            Demandez-le au plus près de la date de la démarche : pour l’Extranjería et la nationalité, les
            antécédents pénaux sont généralement acceptés avec une ancienneté maximale de 3 mois.
          </p>

          <h2 className="mt-10 font-baskerville text-2xl text-encre">Apostille et traduction : l’essentiel</h2>
          <ul className="mt-4 space-y-3">
            {ETAPES.map(([t, d]) => (
              <li key={t} className="rounded-xl border border-cream bg-card p-4 shadow-paper">
                <p className="font-semibold text-encre">{t}</p>
                <p className="mt-1 text-sm text-sepia">{d}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sepia">
            Depuis le 16 février 2019, le{" "}
            <a href="https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-81317" className="text-bleu underline" rel="noopener noreferrer" target="_blank">
              Règlement (UE) 2016/1191
            </a>{" "}
            supprime l’apostille et la légalisation des documents publics, casier judiciaire compris, entre pays de
            l’UE. Il prévoit aussi un <strong>formulaire multilingue standard</strong> qui peut, dans certains cas,
            éviter la traduction, mais pas toujours.
          </p>

          <h2 className="mt-10 font-baskerville text-2xl text-encre">Quand la traduction assermentée est-elle exigée ?</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sepia">
            <li><strong>Extranjería et nationalité</strong> : de nombreux bureaux demandent encore la traduction assermentée en espagnol, même pour un document de l’UE.</li>
            <li><strong>Registro Civil</strong> : traduction généralement exigée.</li>
            <li><strong>Employeurs, universités, ordres professionnels</strong> : ils demandent en général une traduction assermentée.</li>
            <li><strong>Formulaire multilingue</strong> : accepté parfois sans traduction, mais pas toujours.</li>
          </ul>
          <p className="mt-3 text-sepia">
            Une traduction simple ou réalisée en France n’équivaut pas à une traduction assermentée : elle doit être
            faite par un traducteur assermenté nommé par le MAEC. <strong>Confirmez auprès de l’organisme</strong>{" "}
            avant de commander.
          </p>

          <h2 className="mt-10 font-baskerville text-2xl text-encre">Prix et délai de la traduction</h2>
          <p className="mt-3 text-sepia">
            <strong>30 € HT</strong> (document d’une page), livrée en <strong>1 jour ouvré</strong>, en PDF signé
            numériquement.
          </p>

          <div className="mt-10 rounded-2xl border-2 border-bleu/30 bg-gradient-to-br from-bleu/[0.08] to-or/[0.08] p-6 text-center">
            <p className="font-baskerville text-xl font-bold text-encre">Recevez votre devis immédiatement</p>
            <p className="mt-1 text-sm text-sepia">Déposez votre casier judiciaire — prix fixe et délai immédiats. Traducteur assermenté MAEC nº 3850.</p>
            <Link href="/presupuesto-instantaneo" className="mt-4 inline-block rounded-xl bg-bleu px-6 py-3 font-semibold text-white hover:bg-bleu-light">
              Déposer mon document →
            </Link>
          </div>

          <h2 className="mt-10 font-baskerville text-2xl text-encre">Questions fréquentes</h2>
          <div className="mt-4 space-y-3">
            {FAQ_ITEMS.map((f) => (
              <div key={f.question} className="rounded-xl border border-cream bg-card p-4 shadow-paper">
                <h3 className="font-semibold text-encre">{f.question}</h3>
                <p className="mt-1 text-sm text-sepia">{f.answer}</p>
              </div>
            ))}
          </div>

          <p className="mt-8 text-xs text-graphite">
            Sources officielles :{" "}
            <a href="https://casier-judiciaire.justice.gouv.fr/pages/faq/questions.xhtml" className="text-bleu underline" rel="noopener noreferrer" target="_blank">Casier judiciaire national</a> ·{" "}
            <a href="https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-81317" className="text-bleu underline" rel="noopener noreferrer" target="_blank">Règlement (UE) 2016/1191</a>.
            Ces informations sont générales et ne constituent pas un conseil juridique.
          </p>
        </section>
      </main>
    </div>
  );
}
