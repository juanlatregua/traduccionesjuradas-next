type Linea = {
  description: string; quantity: number; unitPrice: number; supplierUnitCost: number; sourceFileUrl?: string | null; pageStart?: number | null;
  /** Solo en lo propuesto: tipo de documento, fuente del precio y motivos de verificación con los que nació la línea. */
  docKind?: string | null; priceSource?: string | null; verify?: string[] | null;
};

/** Qué pasó con cada línea propuesta: la muestra para la autonomía futura (aciertos por tipo de documento y fuente de precio). */
export type ResultadoLinea = { descripcion: string; docKind: string | null; priceSource: string | null; marcada: boolean; motivos: string[]; resultado: "igual" | "precio" | "quitada"; propuesto: number; enviado: number | null };

export type Comparacion = {
  netoPropuesto: number;
  netoEnviado: number;
  igual: boolean;
  /** Una fila por línea propuesta (marcada o no). */
  lineas: ResultadoLinea[];
  /** Líneas que nacieron marcadas «por verificar» y cuántas salieron tal cual tras la revisión humana. */
  marcadas: number;
  marcadasIguales: number;
  cambios: { tipo: "precio" | "quitada" | "añadida"; descripcion: string; propuesto?: number; enviado?: number; costePropuesto?: number; costeEnviado?: number }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const neto = (ls: Linea[]) => r2(ls.reduce((s, l) => s + l.quantity * l.unitPrice, 0));
const clave = (l: Linea) => (l.sourceFileUrl ? `${l.sourceFileUrl}#${l.pageStart ?? ""}` : l.description.trim().toLowerCase());

/** Lo que propuso el motor frente a lo que Juan envió: la base para que el motor aprenda sus decisiones. */
export function compararPropuesta(propuesto: Linea[], enviado: Linea[]): Comparacion {
  const cambios: Comparacion["cambios"] = [];
  const lineas: ResultadoLinea[] = [];
  const fila = (p: Linea, resultado: ResultadoLinea["resultado"], e: Linea | null) =>
    lineas.push({ descripcion: p.description, docKind: p.docKind ?? null, priceSource: p.priceSource ?? null, marcada: (p.verify?.length ?? 0) > 0, motivos: p.verify ?? [], resultado, propuesto: r2(p.quantity * p.unitPrice), enviado: e ? r2(e.quantity * e.unitPrice) : null });
  const env = new Map<string, Linea[]>();
  for (const l of enviado) env.set(clave(l), [...(env.get(clave(l)) ?? []), l]);
  for (const p of propuesto) {
    const e = env.get(clave(p))?.shift();
    if (!e) {
      cambios.push({ tipo: "quitada", descripcion: p.description, propuesto: r2(p.quantity * p.unitPrice) });
      fila(p, "quitada", null);
      continue;
    }
    const cambia = r2(p.quantity * p.unitPrice) !== r2(e.quantity * e.unitPrice) || r2(p.supplierUnitCost) !== r2(e.supplierUnitCost);
    fila(p, cambia ? "precio" : "igual", e);
    if (cambia)
      cambios.push({ tipo: "precio", descripcion: e.description, propuesto: r2(p.quantity * p.unitPrice), enviado: r2(e.quantity * e.unitPrice), costePropuesto: r2(p.supplierUnitCost), costeEnviado: r2(e.supplierUnitCost) });
  }
  for (const resto of env.values()) for (const e of resto) cambios.push({ tipo: "añadida", descripcion: e.description, enviado: r2(e.quantity * e.unitPrice) });
  const netoPropuesto = neto(propuesto);
  const netoEnviado = neto(enviado);
  const marcadas = lineas.filter((l) => l.marcada);
  return { netoPropuesto, netoEnviado, igual: cambios.length === 0, cambios, lineas, marcadas: marcadas.length, marcadasIguales: marcadas.filter((l) => l.resultado === "igual").length };
}
