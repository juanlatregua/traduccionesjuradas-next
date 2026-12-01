import { prisma } from "@/lib/prisma";
import { resolveJurado, type QuoteJurado } from "@/lib/quote-jurado";

type QuoteJuradoRow = {
  id: string;
  translatorName: string | null;
  translatorMaec: string | null;
  lavoriMiembroNombre: string | null;
  sourceLang: string | null;
  targetLang: string | null;
};

// Solo se guarda el nº que faltaba junto a un nombre ya fijado: escribir translatorName
// lo marcaría como «traductor externo» (puente lavori omitido, encargo cerrado sin retirar).
// persist solo desde el envío y el reenvío: /q y las vistas previas son lectura.
export async function resolveQuoteJurado(quote: QuoteJuradoRow, opts: { persist?: boolean } = {}): Promise<QuoteJurado> {
  const name = quote.translatorName?.trim() || quote.lavoriMiembroNombre?.trim();
  const collaborators =
    name && !(quote.translatorName?.trim() && quote.translatorMaec?.trim())
      ? await prisma.collaborator
          .findMany({ where: { swornNumber: { not: null } }, select: { fullName: true, swornNumber: true } })
          .catch((err) => {
            console.error("[quote-jurado] colaboradores no disponibles", err);
            return [];
          })
      : [];
  const jurado = resolveJurado(quote, collaborators);
  if (opts.persist && jurado.source === "collaborator" && jurado.maec && !quote.translatorMaec?.trim()) {
    await prisma.quote
      .updateMany({ where: { id: quote.id, translatorMaec: null }, data: { translatorMaec: jurado.maec } })
      .catch((err) => console.error("[quote-jurado] no se pudo guardar el nº de jurado", err));
  }
  return jurado;
}
