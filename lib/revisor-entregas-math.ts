export type EntregaLeida = { nombre: string; sha256: string | null; texto: string | null; paginas: number | null };

export type DictamenEntrega = {
  estado: "ok" | "avisos" | "no_leida";
  avisos: string[];
  notas: string[];
};

export type RevisionInput = {
  entrega: EntregaLeida;
  otras: EntregaLeida[];
  titulares: string[];
  documentosEncargados: number | null;
  paginasEncargadas: number | null;
  idiomaDestino: string | null;
};

export function revisorEntregasOn(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.REVISOR_ENTREGAS || "").trim().toLowerCase() === "on";
}

export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function palabras(s: string): string[] {
  return normalizar(s).split(" ").filter(Boolean);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

const PARTICULAS = new Set(["de", "del", "la", "las", "los", "el", "y", "da", "do", "dos", "das", "di", "van", "von", "le", "el", "al", "bin", "ben"]);

export function titularAparece(titular: string, texto: string): boolean {
  const tokens = palabras(titular).filter((t) => t.length >= 3 && !PARTICULAS.has(t));
  if (tokens.length === 0) return true;
  const set = new Set(palabras(texto));
  const hit = tokens.filter((t) => set.has(t)).length;
  return hit / tokens.length >= 0.75;
}

const STOP: Record<string, string> = {
  es: "el la los las de del que y en un una por con para se su al es como más pero sus le ha fue son esta este entre sin sobre",
  en: "the of and to in is that for it with as was on be by at this are from or have an not which has were their",
  fr: "le la les de des du et en un une que qui dans pour par sur au aux est sont avec ce cette ses son pas il elle nous vous",
  pt: "o a os as de do da dos das que e em um uma para por com se seu sua ao é não mais como foi são pelo pela nos nas",
  it: "il lo la gli le di del della dei delle che e in un una per con da su al è sono non come più nel nella",
  de: "der die das und den dem des ein eine von zu mit auf für ist im nicht sich auch an als bei nach wurde werden",
  ca: "el la els les de del que i en un una per amb es seu seva al és com més però ha va són aquest aquesta entre sense",
};
const STOP_SETS: Record<string, Set<string>> = Object.fromEntries(Object.entries(STOP).map(([k, v]) => [k, new Set(v.split(" "))]));
const AMBIGUAS: Record<string, Set<string>> = {
  es: new Set(["a", "o", "e"]),
};

export function detectarIdioma(texto: string): { lang: string; puntos: Record<string, number>; palabras: number } {
  const ws = palabras(texto);
  const puntos: Record<string, number> = {};
  for (const [lang, set] of Object.entries(STOP_SETS)) {
    const normSet = new Set([...set].map((w) => normalizar(w)));
    puntos[lang] = ws.filter((w) => normSet.has(w) && !AMBIGUAS[lang]?.has(w)).length;
  }
  const orden = Object.entries(puntos).sort((a, b) => b[1] - a[1]);
  return { lang: orden[0][1] > 0 ? orden[0][0] : "", puntos, palabras: ws.length };
}

const BR = /\b(voce|voces|contato|fato|onibus|otimo|celular|cadastro|registro geral)\b/g;
const PT = /\b(facto|contacto|actual|acto|telemovel|autocarro|direccao|bilhete de identidade)\b/g;

export function variantePortugues(texto: string): "PT-BR" | "PT-PT" | null {
  const n = normalizar(texto);
  const br = (n.match(BR) || []).length;
  const pt = (n.match(PT) || []).length;
  if (br >= 2 && br >= pt + 2) return "PT-BR";
  if (pt >= 2 && pt >= br + 2) return "PT-PT";
  return null;
}

const FORMULA =
  /(traductor[a]?(\s*[-–/]?\s*int[eé]rprete)?\s+jurad[oa]|int[eé]rprete\s+jurad[oa]|sworn\s+translator|traduct(eur|rice)\s+(jur[eé]e?|assermentée?)|tradutor[a]?\s+(jurad[oa]|juramentad[oa])|traduttore\s+giurato|vereidigte[rn]?\s+(ü|u)bersetzer)/i;
const MAEC = /\bMAEC\b[^\d]{0,20}\d{2,5}|\bn\.?\s?[º°o]\.?\s*\d{3,5}\b.{0,40}\bMAEC\b/i;

export function tieneFormula(texto: string): boolean {
  return FORMULA.test(texto.normalize("NFC"));
}

export function tieneNumeroMaec(texto: string): boolean {
  return MAEC.test(texto);
}

export function revisarEntrega(i: RevisionInput): DictamenEntrega {
  const avisos: string[] = [];
  const notas: string[] = [];
  const { entrega, otras } = i;

  for (const o of otras) {
    if (entrega.sha256 && o.sha256 && entrega.sha256 === o.sha256) {
      avisos.push(`⚠ copia de ${o.nombre} (archivo idéntico)`);
      continue;
    }
    if (entrega.texto && o.texto) {
      const a = normalizar(entrega.texto);
      const b = normalizar(o.texto);
      if (a.length >= 50 && a === b) {
        avisos.push(`⚠ copia de ${o.nombre} (mismo texto, distinto archivo)`);
        continue;
      }
      const wa = new Set(a.split(" "));
      const wb = new Set(b.split(" "));
      if (wa.size >= 30 && wb.size >= 30 && jaccard(wa, wb) >= 0.97) {
        avisos.push(`⚠ casi idéntica a ${o.nombre} (más del 97 % del texto coincide)`);
      }
    }
  }

  const entregadas = 1 + otras.length;
  if (i.documentosEncargados && entregadas < i.documentosEncargados) {
    avisos.push(`Entregas recibidas hasta ahora: ${entregadas} de ${i.documentosEncargados} documentos encargados`);
  }
  if (i.paginasEncargadas) {
    const paginas = [entrega, ...otras].reduce((s, e) => s + (e.paginas || 0), 0);
    if (paginas > 0 && paginas < Math.ceil(i.paginasEncargadas / 2)) {
      avisos.push(`Páginas entregadas: ${paginas}; encargadas: ${i.paginasEncargadas}`);
    }
  }

  const legible = !!entrega.texto && palabras(entrega.texto).length >= 20;
  if (!legible) {
    notas.push("No he podido leerla (sin texto extraíble): revísala a mano.");
    return { estado: avisos.length ? "avisos" : "no_leida", avisos, notas };
  }
  const texto = entrega.texto as string;

  const todos = [texto, ...otras.map((o) => o.texto || "")].join("\n");
  for (const t of i.titulares) {
    if (!titularAparece(t, todos)) avisos.push(`Titular «${t}» no aparece en el texto de las entregas recibidas`);
  }

  const destino = (i.idiomaDestino || "").toLowerCase().slice(0, 2);
  if (destino && STOP_SETS[destino]) {
    const d = detectarIdioma(texto);
    if (d.palabras >= 30 && d.lang && d.lang !== destino && d.puntos[d.lang] >= (d.puntos[destino] || 0) * 1.3 + 3) {
      avisos.push(`Idioma: el texto parece estar en ${d.lang.toUpperCase()} y el destino es ${destino.toUpperCase()}`);
    }
    if (destino === "pt") {
      const v = variantePortugues(texto);
      if (v) notas.push(`El portugués parece ${v}: comprueba que es la variante pedida.`);
    }
  }

  if (!tieneFormula(texto)) avisos.push("Falta la fórmula de traductor/a jurado/a");
  else if (!tieneNumeroMaec(texto)) avisos.push("La fórmula de jurado no lleva nº MAEC legible");

  return { estado: avisos.length ? "avisos" : "ok", avisos, notas };
}

export function dictamenEnLineas(d: DictamenEntrega): string[] {
  if (d.estado === "ok") return ["Revisión automática: sin avisos (duplicados, titular, idioma y firma correctos)."];
  return [
    d.estado === "no_leida" ? "Revisión automática: no he podido leerla." : `Revisión automática: ${d.avisos.length} aviso(s).`,
    ...d.avisos.map((a) => `- ${a}`),
    ...d.notas.map((n) => `- ${n}`),
  ];
}
