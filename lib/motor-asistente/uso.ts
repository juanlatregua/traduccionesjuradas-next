export type FilaUso = { createdAt: Date; estado: string; costCents: number | null; ms: number | null };
export type TotalMes = { mes: string; lecturas: number; errores: number; costCents: number; ms: number };

/** Usage rows say how many quote requests each translator gets: after 90 days only monthly totals without member remain. */
export function totalesPorMes(filas: FilaUso[]): TotalMes[] {
  const m = new Map<string, TotalMes>();
  for (const f of filas) {
    const mes = f.createdAt.toISOString().slice(0, 7);
    const t = m.get(mes) ?? { mes, lecturas: 0, errores: 0, costCents: 0, ms: 0 };
    if (f.estado === "error") t.errores++;
    else t.lecturas++;
    t.costCents += f.costCents ?? 0;
    t.ms += f.ms ?? 0;
    m.set(mes, t);
  }
  return [...m.values()];
}
