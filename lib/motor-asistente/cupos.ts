export const CUPO = { simultaneas: 3, diaMiembro: 60, diaTotal: 300 } as const;
/** A reading still «en_cola»/«leyendo» after this was cut off (maxDuration is 300 s): it no longer holds a slot. */
export const ACTIVA_MS = 10 * 60 * 1000;
const REINTENTO_SIMULTANEAS_S = 15;

export type Uso = { activasMiembro: number; hoyMiembro: number; hoyTotal: number };
export type Exceso = { status: 429; error: string; retryAfter: number };

/** The quota day is the UTC day. */
export const inicioDelDia = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
export const segundosHastaMañana = (now: Date) => Math.max(1, Math.ceil((inicioDelDia(now).getTime() + 86_400_000 - now.getTime()) / 1000));

export function decidirCupo(uso: Uso, now: Date): Exceso | null {
  if (uso.hoyTotal >= CUPO.diaTotal) return { status: 429, error: `Cupo diario del servicio agotado (${CUPO.diaTotal} lecturas).`, retryAfter: segundosHastaMañana(now) };
  if (uso.hoyMiembro >= CUPO.diaMiembro) return { status: 429, error: `Cupo diario del miembro agotado (${CUPO.diaMiembro} lecturas).`, retryAfter: segundosHastaMañana(now) };
  if (uso.activasMiembro >= CUPO.simultaneas) return { status: 429, error: `Ya hay ${CUPO.simultaneas} lecturas en curso para este miembro.`, retryAfter: REINTENTO_SIMULTANEAS_S };
  return null;
}
