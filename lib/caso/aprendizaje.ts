type Linea = { description: string; quantity: number; unitPrice: number; supplierUnitCost: number; sourceFileUrl?: string | null; pageStart?: number | null };

export type Comparacion = {
  netoPropuesto: number;
  netoEnviado: number;
  igual: boolean;
  cambios: { tipo: "precio" | "quitada" | "añadida"; descripcion: string; propuesto?: number; enviado?: number; costePropuesto?: number; costeEnviado?: number }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const neto = (ls: Linea[]) => r2(ls.reduce((s, l) => s + l.quantity * l.unitPrice, 0));
const clave = (l: Linea) => (l.sourceFileUrl ? `${l.sourceFileUrl}#${l.pageStart ?? ""}` : l.description.trim().toLowerCase());

/** Lo que propuso el motor frente a lo que Juan envió: la base para que el motor aprenda sus decisiones. */
export function compararPropuesta(propuesto: Linea[], enviado: Linea[]): Comparacion {
  const cambios: Comparacion["cambios"] = [];
  const env = new Map<string, Linea[]>();
  for (const l of enviado) env.set(clave(l), [...(env.get(clave(l)) ?? []), l]);
  for (const p of propuesto) {
    const e = env.get(clave(p))?.shift();
    if (!e) cambios.push({ tipo: "quitada", descripcion: p.description, propuesto: r2(p.quantity * p.unitPrice) });
    else if (r2(p.quantity * p.unitPrice) !== r2(e.quantity * e.unitPrice) || r2(p.supplierUnitCost) !== r2(e.supplierUnitCost))
      cambios.push({ tipo: "precio", descripcion: e.description, propuesto: r2(p.quantity * p.unitPrice), enviado: r2(e.quantity * e.unitPrice), costePropuesto: r2(p.supplierUnitCost), costeEnviado: r2(e.supplierUnitCost) });
  }
  for (const resto of env.values()) for (const e of resto) cambios.push({ tipo: "añadida", descripcion: e.description, enviado: r2(e.quantity * e.unitPrice) });
  const netoPropuesto = neto(propuesto);
  const netoEnviado = neto(enviado);
  return { netoPropuesto, netoEnviado, igual: cambios.length === 0, cambios };
}
