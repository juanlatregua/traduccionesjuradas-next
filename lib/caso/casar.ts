// lib/caso/casar.ts — Casado de contactos entre canales (lógica PURA; la BD vive en casar-db.ts).
// Orden de Juan, 7-dic-2026 (Catalin: WhatsApp «~Catalin Marin» + puerta web «Catalin», mismo PDF,
// dos casos y aviso de lead con el cliente ya pagado). Cinco señales, una base de datos (el Caso):
//   documento (misma huella) · email · teléfono  → fuertes: una basta.
//   nombre + par conocido y coincidente + ≤2 h    → casa solo con candidato único.
// Todo lo demás que se parezca es «dudoso»: no se une, el aviso lo pregunta con enlace.

export const VENTANA_CASADO_HORAS = 48;
export const VENTANA_NOMBRE_HORAS = 2;
const VENTANA_DUDA_NOMBRE_HORAS = 24;
const H = 36e5;

export type Canal = "web" | "whatsapp" | "email" | "otro";
export type Senal = "documento" | "email" | "telefono" | "nombre";

export type Contacto = {
  id: string;
  /** caso = un Caso con sus hijos; mensajes = entrantes del mismo remitente aún sin caso; lead = fila del aviso. */
  tipo: "caso" | "mensajes" | "lead";
  canal: Canal;
  nombre: string | null;
  emails: string[]; // reales, normalizados
  phones: string[]; // 9 últimos dígitos
  hashes: string[];
  pares: string[]; // "DE>ES"
  desde: Date;
  hasta: Date;
  /** Tiene presupuesto, solicitud de precio o pedido: nunca se absorbe. */
  negocio: boolean;
  agencia: boolean;
  /** Caso sin cerrar por pedido (ABIERTO o PERDIDO): se puede absorber. */
  abierto: boolean;
  etiqueta: string;
  href: string;
};

export type Casado =
  | { accion: "casar"; con: Contacto; senales: Senal[] }
  | { accion: "dudoso"; posibles: Contacto[]; motivo: string }
  | { accion: "nada" };

const ORIGEN_CANAL: Record<string, Canal> = { puerta: "web", puerta_pago: "web", "entrada:web": "web", whatsapp: "whatsapp", email: "email" };
export const canalDeOrigen = (origen: string | null | undefined): Canal => ORIGEN_CANAL[String(origen || "")] || "otro";
const esMensaje = (c: Contacto) => c.canal === "whatsapp" || c.canal === "email";

/** «~Catalin Marín» → ["catalin", "marin"]. */
export function tokensNombre(nombre: string | null | undefined): string[] {
  return String(nombre || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/** Mismo primer nombre (≥3 letras); si los dos traen apellido, además uno en común. */
export function nombresCasan(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = tokensNombre(a);
  const y = tokensNombre(b);
  if (!x.length || !y.length || x[0] !== y[0] || x[0].length < 3) return false;
  if (x.length === 1 || y.length === 1) return true;
  return x.slice(1).some((t) => y.slice(1).includes(t));
}

const comparten = (a: string[], b: string[]) => a.some((x) => b.includes(x));
const distintos = (a: string[], b: string[]) => a.length > 0 && b.length > 0 && !comparten(a, b);
/** Horas entre dos intervalos de actividad (0 si se solapan). */
const hueco = (a: Contacto, b: Contacto) => Math.max(0, Math.max(a.desde.getTime(), b.desde.getTime()) - Math.min(a.hasta.getTime(), b.hasta.getTime())) / H;
const entreLlegadas = (a: Contacto, b: Contacto) => Math.abs(a.desde.getTime() - b.desde.getTime()) / H;

/** Un caso que se movió hace menos de esto puede tener una lectura o un presupuesto en marcha: no se borra aún. */
export const REPOSO_MIN = 15;
export const reposado = (lastActivityAt: Date, ahora: Date) => ahora.getTime() - lastActivityAt.getTime() >= REPOSO_MIN * 6e4;

export const absorbible = (c: Contacto) => c.tipo !== "caso" || (!c.negocio && c.abierto);

/**
 * Contrapartes de `m` en OTRO canal (al menos uno de los dos es WhatsApp o email), dentro de 48 h.
 * Si los dos son casos absorbibles, el par solo se mira desde el que se absorbe: el de mensaje,
 * y entre dos de mensaje, el más reciente.
 */
export function candidatosDe(m: Contacto, todos: Contacto[]): Contacto[] {
  if (!absorbible(m)) return [];
  return todos.filter((c) => {
    if (c.id === m.id || c.tipo !== "caso" || c.canal === m.canal || !(esMensaje(m) || esMensaje(c))) return false;
    if (hueco(m, c) > VENTANA_CASADO_HORAS) return false;
    if (m.tipo === "caso" && absorbible(c)) {
      if (esMensaje(m) !== esMensaje(c)) return esMensaje(m);
      return m.desde.getTime() > c.desde.getTime() || (m.desde.getTime() === c.desde.getTime() && m.id > c.id);
    }
    return true;
  });
}

export function decidirCasado(m: Contacto, todos: Contacto[]): Casado {
  const fuertes: { c: Contacto; senales: Senal[] }[] = [];
  const porNombre: { c: Contacto; par: boolean }[] = [];
  const dudas: { c: Contacto; motivo: string }[] = [];

  for (const c of candidatosDe(m, todos)) {
    const doc = comparten(m.hashes, c.hashes);
    const email = comparten(m.emails, c.emails);
    const tel = comparten(m.phones, c.phones);
    const senales: Senal[] = [...(doc ? ["documento" as const] : []), ...(email ? ["email" as const] : []), ...(tel ? ["telefono" as const] : [])];
    if (doc) {
      fuertes.push({ c, senales });
    } else if (email || tel) {
      if (distintos(m.hashes, c.hashes)) dudas.push({ c, motivo: "mismo contacto con documentos distintos" });
      else if (!email && distintos(m.emails, c.emails)) dudas.push({ c, motivo: "mismo teléfono con emails distintos" });
      else fuertes.push({ c, senales });
    } else if (nombresCasan(m.nombre, c.nombre)) {
      // Otro email, otro teléfono u otro documento conocidos en los dos lados: es otra persona.
      if (distintos(m.emails, c.emails) || distintos(m.phones, c.phones) || distintos(m.hashes, c.hashes)) continue;
      if (entreLlegadas(m, c) <= VENTANA_NOMBRE_HORAS) porNombre.push({ c, par: comparten(m.pares, c.pares) });
      else if (entreLlegadas(m, c) <= VENTANA_DUDA_NOMBRE_HORAS) dudas.push({ c, motivo: "mismo nombre" });
    }
  }

  const casar = (c: Contacto, senales: Senal[]): Casado => {
    if (m.agencia || c.agencia) return { accion: "dudoso", posibles: [c], motivo: "agencia: encargos en paralelo" };
    if (m.negocio && c.negocio) return { accion: "dudoso", posibles: [c], motivo: "los dos tienen presupuesto o pedido" };
    return { accion: "casar", con: c, senales };
  };

  if (fuertes.length === 1) return casar(fuertes[0].c, fuertes[0].senales);
  if (fuertes.length > 1) return { accion: "dudoso", posibles: fuertes.map((f) => f.c), motivo: "varios candidatos" };
  if (porNombre.length === 1 && porNombre[0].par && dudas.length === 0) return casar(porNombre[0].c, ["nombre"]);
  const posibles = [...porNombre.map((p) => p.c), ...dudas.map((d) => d.c)];
  if (posibles.length === 0) return { accion: "nada" };
  const motivo = porNombre.length > 1 ? "varios candidatos con el mismo nombre" : porNombre.length === 1 ? "mismo nombre, sin par que lo confirme" : dudas[0].motivo;
  return { accion: "dudoso", posibles: [...new Map(posibles.map((p) => [p.id, p])).values()], motivo };
}

/** Texto del aviso para una coincidencia dudosa. */
export const preguntaCasado = (posibles: { etiqueta: string }[]) => `¿Es el mismo que ${posibles.map((p) => p.etiqueta).join(" o ")}?`;
