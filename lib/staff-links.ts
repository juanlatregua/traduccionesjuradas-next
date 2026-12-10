// Única fuente de los enlaces de staff (zona traductor). Sin imports: lo usan módulos que corren bajo node --test.
// Relativos (`href*`) para pantallas; `abs(path, base?)` los vuelve absolutos para emails/SMS/avisos.
export const STAFF_SITE = "https://www.traduccionesjuradas.net";
const Z = "/zona-traductor";

/** Concatena sin tocar nada: la base la pone quien llama (NEXTAUTH_URL, SITE…) o, por defecto, la web pública. */
export const abs = (path: string, base: string = STAFF_SITE) => `${base}${path}`;

type Params = Record<string, string | number | null | undefined> | URLSearchParams;
const qs = (p?: Params): string => {
  if (!p) return "";
  if (p instanceof URLSearchParams) return p.toString();
  return Object.entries(p)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
};
const withQs = (path: string, p?: Params) => {
  const q = qs(p);
  return q ? `${path}?${q}` : path;
};

export const hrefZona = () => Z;
export const hrefHoy = () => `${Z}/hoy`;
/** Ficha del caso (la de la mesa). Con MESA_V2=off, /caso/[id] redirige a la ficha antigua /casos/[id]. */
export const CASO_BASE = `${Z}/caso`;
export const hrefCaso = (casoId: string) => `${CASO_BASE}/${casoId}`;
export const hrefDiscrepancias = () => `${Z}/casos/discrepancias`;
export const hrefPresupuesto = (quoteId: string) => `${Z}/presupuestos/${quoteId}`;
export const hrefPedido = (reference: string) => `${Z}/pedido/${encodeURIComponent(reference)}`;
export const hrefCliente = (email: string) => `${Z}/clientes/${encodeURIComponent(email)}`;
/** Constructor de presupuestos. `params`: lead, session, inbox, exp, customerEmail… (encodeURIComponent por valor). */
export const hrefConstructor = (params?: Params) => withQs(`${Z}/presupuesto`, params);
/** Dónde se monta el presupuesto de un mensaje de la bandeja (email o WhatsApp): el constructor nuevo dentro del caso;
 * sin la ficha, la lectura del expediente; sin ninguno de los dos (o sin documentos), el constructor antiguo. */
export function hrefMontarDeBandeja(o: { inbox: string; exp: string | null; casoId: string | null; fichaOn: boolean; lecturaOn: boolean }): string {
  if (o.exp && o.casoId && o.fichaOn) return `${hrefCaso(o.casoId)}#presupuesto`;
  if (o.exp && o.lecturaOn) return hrefLectura({ session: `exp:${o.exp}` });
  return hrefConstructor({ inbox: o.inbox, exp: o.exp });
}
/** Bandeja de entrada de staff. */
export const hrefBandeja = (id?: string) => (id ? `/zona-traductor/bandeja?id=${encodeURIComponent(id)}` : "/zona-traductor/bandeja");
/** Lector de requerimientos; solo vive con LECTURA_CONSTRUCTOR=on (ver lib/lectura-constructor/flag.ts). */
export const hrefLectura = (params?: Params) => withQs(`${Z}/lectura`, params);
export const hrefVigia = () => `${Z}/vigia`;
export const hrefTarifario = () => `${Z}/tarifario`;
export const hrefFacturas = () => `${Z}/facturas`;
export const hrefPresupuestos = () => `${Z}/presupuestos`;
/** Solicitud de precio en lavori: constructor atado a la solicitud. */
export function hrefSolicitud(l: { ref: string; expedienteRef: string | null }): string {
  const exp = l.expedienteRef && !l.expedienteRef.startsWith("puerta:") ? `&exp=${encodeURIComponent(l.expedienteRef)}` : "";
  return `${Z}/presupuesto?lead=${encodeURIComponent(l.ref)}${exp}`;
}
