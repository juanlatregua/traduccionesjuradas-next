import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { readBlob } from "@/lib/blob-store";
import { extractPdfText } from "@/lib/ai/extract-text";
import { revisarEntrega, revisorEntregasOn, type DictamenEntrega, type EntregaLeida } from "@/lib/revisor-entregas-math";

const MAX_BYTES = 12_000_000;
const MAX_OTRAS = 6;

async function leer(url: string, nombre: string, contentType: string | null): Promise<EntregaLeida> {
  const base: EntregaLeida = { nombre, sha256: null, texto: null, paginas: null };
  try {
    const r = await readBlob(url);
    if (!r.ok) return base;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_BYTES) return base;
    base.sha256 = createHash("sha256").update(buf).digest("hex");
    if (/pdf/i.test(contentType || "") || /\.pdf$/i.test(nombre)) {
      const t = await extractPdfText(buf);
      base.paginas = t.pages || null;
      if (t.hasTextLayer) base.texto = t.text;
    }
  } catch (e) {
    console.error("[revisor-entregas] lectura falló", (e as Error)?.message);
  }
  return base;
}

export async function revisarEntregaRecibida(args: {
  orderId: string;
  casoId: string | null;
  langPair: string | null;
  url: string;
  nombre: string;
  contentType: string | null;
  env?: Record<string, string | undefined>;
}): Promise<DictamenEntrega | null> {
  if (!revisorEntregasOn(args.env)) return null;
  try {
    const entrega = await leer(args.url, args.nombre, args.contentType);

    const previas = await prisma.orderEvent.findMany({
      where: {
        type: "lavori.entrega_subida",
        order: args.casoId ? { OR: [{ id: args.orderId }, { casoId: args.casoId }] } : { id: args.orderId },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    const vistas = new Set([args.url]);
    const otrasRef: { url: string; nombre: string; ct: string | null }[] = [];
    for (const e of previas) {
      const p = (e.payload as any) || {};
      const url = String(p.attachmentUrl || "");
      if (!url || vistas.has(url)) continue;
      vistas.add(url);
      otrasRef.push({ url, nombre: String(p.nombre || "entrega.pdf"), ct: p.contentType ? String(p.contentType) : null });
    }
    const otras = await Promise.all(otrasRef.slice(0, MAX_OTRAS).map((o) => leer(o.url, o.nombre, o.ct)));

    let titulares: string[] = [];
    let documentosEncargados: number | null = null;
    let paginasEncargadas: number | null = null;
    if (args.casoId) {
      const lote = await prisma.lecturaLote.findFirst({
        where: { casoId: args.casoId, documents: { some: {} } },
        orderBy: { createdAt: "desc" },
        include: { documents: { where: { included: true } } },
      });
      if (lote && lote.documents.length) {
        documentosEncargados = lote.documents.length;
        paginasEncargadas = lote.documents.reduce((s, d) => s + (d.pageCount || 0), 0) || null;
        titulares = lote.documents.map((d) => (d.holder || "").trim()).filter(Boolean);
      }
    }

    const [from, to] = String(args.langPair || "").toLowerCase().split(/\s*(?:->|→|>|-)\s*/);
    const dictamen = revisarEntrega({
      entrega,
      otras,
      titulares: [...new Set(titulares)],
      documentosEncargados,
      paginasEncargadas,
      idiomaDestino: from && to ? to : null,
    });

    await prisma.orderEvent.create({
      data: {
        orderId: args.orderId,
        type: "delivery.auto_review",
        message: dictamen.estado === "ok" ? `Revisión automática de ${args.nombre}: sin avisos.` : `Revisión automática de ${args.nombre}: ${dictamen.estado === "no_leida" ? "no he podido leerla" : `${dictamen.avisos.length} aviso(s)`}.`,
        payload: { attachmentUrl: args.url, nombre: args.nombre, sha256: entrega.sha256, ...dictamen },
      },
    });
    return dictamen;
  } catch (e) {
    console.error("[revisor-entregas] falló", (e as Error)?.message);
    return null;
  }
}
