// app/traducao-certificada/page.tsx — Home em português (caixa de ferramentas),
// mesmo componente lang-aware que ES/FR. Dados estruturados localizados (AEO).
import type { Metadata } from "next";
import { SchemaFAQ } from "@/components/SchemaFAQ";
import { SchemaBreadcrumbs } from "@/components/SchemaBreadcrumbs";
import { SchemaPerson } from "@/components/SchemaPerson";
import { SchemaService } from "@/components/SchemaService";
import { SchemaHowTo } from "@/components/SchemaHowTo";
import HomeV2 from "@/components/HomeV2";
import HomeHero from "@/components/home/HomeHero";
import RespuestaDirecta from "@/components/home/RespuestaDirecta";
import { HOME_FAQ, HOME_HOWTO } from "@/lib/i18n/home-schema";
import { LOCALE_ABS, HREFLANG_ALTERNATES, LOCALE_HOME_LABEL } from "@/lib/i18n/locales";

export const metadata: Metadata = {
  title: { absolute: "Tradução certificada espanhol ↔ português · validade oficial em Espanha" },
  description:
    "Tradução certificada oficial em 10 idiomas, 100% online. Envie o seu documento e receba um orçamento fechado antes de pagar. Tradutores habilitados pelo MAEC de Espanha. Português desde 40 € + IVA, orçamento normalmente no mesmo dia.",
  alternates: { canonical: LOCALE_ABS.pt, languages: HREFLANG_ALTERNATES },
  openGraph: {
    images: ["https://www.traduccionesjuradas.net/opengraph-image.png"],
    title: "Tradução certificada espanhol ↔ português",
    description: "Preço fechado antes de pagar. Tradutores habilitados pelo Ministério dos Negócios Estrangeiros de Espanha (MAEC). Desde 40 € + IVA.",
    locale: "pt_PT",
    url: LOCALE_ABS.pt,
  },
};

export default function TraducaoCertificadaPage() {
  return (
    <div lang="pt" className="min-h-screen bg-parchment text-sepia">
      <SchemaBreadcrumbs id="breadcrumbs-home-pt" items={[{ name: LOCALE_HOME_LABEL.pt, url: LOCALE_ABS.pt }]} />
      <SchemaPerson id="schema-person-home-pt" gestor />
      <SchemaService id="schema-service-home-pt" serviceName="Tradução certificada (jurada) espanhol ↔ português" serviceDescription="Tradução certificada (jurada) de documentos para uso perante as autoridades espanholas, por tradutores habilitados pelo Ministério dos Negócios Estrangeiros espanhol (MAEC). Entrega online em PDF assinado digitalmente; orçamento fechado antes de pagar." serviceUrl={LOCALE_ABS.pt} serviceType="Tradução certificada" />
      <SchemaFAQ items={HOME_FAQ.pt} id="schema-faq-home-pt" />
      <SchemaHowTo id="schema-howto-home-pt" name={HOME_HOWTO.pt.name} description={HOME_HOWTO.pt.description} steps={HOME_HOWTO.pt.steps} />
      <HomeV2 lang="pt" hero={<><HomeHero lang="pt" /><RespuestaDirecta lang="pt" /></>} />
    </div>
  );
}
