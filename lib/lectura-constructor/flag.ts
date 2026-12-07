/** LECTURA_CONSTRUCTOR=on opens the new constructor screen and its endpoints; anything else leaves production as it was. */
export function lecturaConstructorOn(env: Record<string, string | undefined> = process.env): boolean {
  return (env.LECTURA_CONSTRUCTOR || "").trim().toLowerCase() === "on";
}

/** CASO_PRESUPUESTO=on mounts the quote from the caso ficha (reading per pair inside the ficha). */
export function casoPresupuestoOn(env: Record<string, string | undefined> = process.env): boolean {
  return (env.CASO_PRESUPUESTO || "").trim().toLowerCase() === "on";
}

/** The caso ficha that mounts the quote is served: CASO_PRESUPUESTO=on and the mesa not switched off (MESA_V2=off sends /caso/[id] to the old ficha). */
export function fichaPresupuestoOn(env: Record<string, string | undefined> = process.env): boolean {
  return casoPresupuestoOn(env) && env.MESA_V2 !== "off";
}

/** The /api/zona-traductor/lectura* endpoints serve the constructor screen and the caso ficha. */
export function lecturaApiOn(env: Record<string, string | undefined> = process.env): boolean {
  return lecturaConstructorOn(env) || casoPresupuestoOn(env);
}

/** The route refuses to read without an explicit ceiling: it must match the memory configured for the function. */
export function explicitRssCeilingMb(env: Record<string, string | undefined> = process.env): number | null {
  const n = Number(env.LECTURA_RSS_CEILING_MB);
  return Number.isFinite(n) && n >= 256 ? Math.floor(n) : null;
}
