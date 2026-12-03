import { presupuestoDelHilo, type QuoteDelHilo } from "../caso/hilo.ts";
import { compararIdentidad, identidadDe } from "../caso/identidad.ts";
import type { QuotePayload } from "./lines.ts";

export type ParDelCaso = { par: string; sourceLang: string | null; targetLang: string | null };

const code = (s: string | null | undefined) => {
  const c = String(s || "").trim().toLowerCase();
  return /^[a-z]{2,3}$/.test(c) ? c : null;
};

/** Pairs of the caso (Caso.pares + what each entrada asked for). A pair with unknown source is dropped when the same target has a known one. */
export function paresDelCaso(pares: readonly string[], entradas: readonly { sourceLang: string | null; targetLang: string | null; targetLangs: readonly string[] }[]): ParDelCaso[] {
  const raw: { s: string | null; t: string | null }[] = [];
  for (const p of pares) {
    const [s, t] = String(p).split(/->|>/);
    raw.push({ s: code(s), t: code(t) });
  }
  for (const e of entradas) {
    const targets = e.targetLangs.length ? e.targetLangs : e.targetLang ? [e.targetLang] : [];
    for (const t of targets) raw.push({ s: code(e.sourceLang), t: code(t) });
  }
  const out = new Map<string, ParDelCaso>();
  for (const { s, t } of raw) {
    if (!t || s === t) continue;
    const par = `${(s || "?").toUpperCase()}>${t.toUpperCase()}`;
    if (!out.has(par)) out.set(par, { par, sourceLang: s, targetLang: t });
  }
  const known = new Set([...out.values()].filter((p) => p.sourceLang).map((p) => p.targetLang));
  return [...out.values()].filter((p) => p.sourceLang || !known.has(p.targetLang));
}

/** Live quote of the pair; with unknown source, any live quote towards that target. */
export function vivoDelPar<T extends QuoteDelHilo>(quotes: T[], casoId: string, p: ParDelCaso): T | null {
  if (!p.targetLang) return null;
  if (p.sourceLang) return presupuestoDelHilo(quotes, casoId, `${p.sourceLang}>${p.targetLang}`);
  const sources = [...new Set(quotes.filter((q) => code(q.targetLang) === p.targetLang).map((q) => code(q.sourceLang)).filter(Boolean))];
  for (const s of sources) {
    const q = presupuestoDelHilo(quotes, casoId, `${s}>${p.targetLang}`);
    if (q) return q;
  }
  return null;
}

export type SeccionPresupuesto<T> = { par: ParDelCaso; vivo: T | null };

/** One section per pair; with no known pair, one open section where the target is typed in. */
export function seccionesPresupuesto<T extends QuoteDelHilo>(pares: ParDelCaso[], quotes: T[], casoId: string): SeccionPresupuesto<T>[] {
  const list = pares.length ? pares : [{ par: "?", sourceLang: null, targetLang: null }];
  return list.map((par) => ({ par, vivo: vivoDelPar(quotes, casoId, par) }));
}

export type LoteRef = { id: string; fingerprint: string; targetLang: string | null; createdAt: Date };

/** The pair's lote: same files and pair (fingerprint) is the one to work on; else the newest towards the same target, only to show it. */
export function loteDelPar<T extends LoteRef>(lotes: readonly T[], fingerprint: string | null, targetLang: string | null, taken: ReadonlySet<string> = new Set()): { lote: T; exact: boolean } | null {
  const newest = [...lotes].filter((l) => !taken.has(l.id)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const exact = fingerprint ? newest.find((l) => l.fingerprint === fingerprint) : undefined;
  if (exact) return { lote: exact, exact: true };
  const old = targetLang ? newest.find((l) => l.targetLang === targetLang) : undefined;
  return old ? { lote: old, exact: false } : null;
}

/** An old lote belongs to a pair only if every included document comes from the pair's source. */
export function mismoOrigen(documents: readonly { included: boolean; sourceLang: string }[], sourceLang: string | null): boolean {
  const inc = documents.filter((d) => d.included);
  return !sourceLang || (inc.length > 0 && inc.every((d) => code(d.sourceLang) === sourceLang));
}

/** The lote no longer reads what the source has now (files added or removed): it can be shown, never confirmed nor turned into a quote. */
export function staleFiles(loteFiles: readonly { url: string | null }[], currentUrls: readonly string[]): boolean {
  const had = new Set(loteFiles.map((f) => f.url).filter((u): u is string => Boolean(u)));
  const now = new Set(currentUrls);
  return [...now].some((u) => !had.has(u)) || [...had].some((u) => !now.has(u));
}

/** casoId from the body anchors the quote only if its contact is the caso's client (email, or phone without a different email). */
export function anclaDelCaso(
  contacto: { email?: string | null; phone?: string | null },
  caso: { email: string | null; phone9: string | null },
  opts: { alias?: string[][]; propios?: (string | null | undefined)[] } = {},
): boolean {
  const f = compararIdentidad(identidadDe(contacto, opts), identidadDe({ email: caso.email, phone: caso.phone9 }, opts));
  return f === "fuerte" || f === "telefono";
}

/** Body for POST /api/quotes from a confirmed reading: the caso goes as anchor so the quote lands in it. */
export function quoteRequestBody(
  payload: QuotePayload,
  source: { kind: string; casoId?: string },
  client: { name: string; email: string; phone: string },
  expedienteRef: string | null,
) {
  return {
    ...payload,
    ...(source.kind === "caso" && source.casoId ? { casoId: source.casoId } : {}),
    customerName: client.name.trim(),
    customerEmail: client.email.trim(),
    customerPhone: client.phone.trim() || undefined,
    expedienteRef: expedienteRef || undefined,
    discountType: "NONE" as const,
    discountValue: 0,
  };
}
