import { sanearProcedencia, type Procedencia } from "./procedencia.ts";

const KEY = "tj_llegada";
// Primera visita (90 días): solo host de procedencia, ruta de entrada, utm, tipo de clic y día. Sin identificadores.
const COOKIE = "tj_origen";
const MAX_AGE = 90 * 24 * 3600;

function hostOfReferrer(): string {
  try {
    return document.referrer ? new URL(document.referrer).hostname : "";
  } catch {
    return "";
  }
}

const PRIVATE = /^\/(q|entrega|expediente|encargo|pedido|caso|area-cliente)(\/|$)/;

function landingOf(path: string): string {
  const m = PRIVATE.exec(path);
  return m ? `/${m[1]}` : path;
}

function llegadaActual() {
  const q = new URLSearchParams(location.search);
  const clic = (["gclid", "msclkid", "fbclid"] as const).find((k) => q.has(k));
  return {
    referrer: hostOfReferrer(), landing: landingOf(location.pathname),
    utm_source: q.get("utm_source"), utm_medium: q.get("utm_medium"), utm_campaign: q.get("utm_campaign"), utm_term: q.get("utm_term"), utm_content: q.get("utm_content"),
    clic, dia: new Date().toISOString().slice(0, 10),
  };
}

const rechazada = () => {
  try {
    return localStorage.getItem("tj_cookie_consent") === "essential";
  } catch {
    return false;
  }
};

function leerCookie(): unknown {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`));
  try {
    return m ? JSON.parse(decodeURIComponent(m[1])) : null;
  } catch {
    return null;
  }
}

function escribirCookie(v: unknown, maxAge: number) {
  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(v))}; Max-Age=${maxAge}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}

export function registrarLlegada(): void {
  if (/^\/(admin|zona-traductor)(\/|$)/.test(location.pathname)) return;
  try {
    if (!sessionStorage.getItem(KEY)) sessionStorage.setItem(KEY, JSON.stringify(llegadaActual()));
  } catch {}
  try {
    if (rechazada()) { if (leerCookie()) escribirCookie("", 0); }
    else if (!leerCookie()) escribirCookie(sanearProcedencia(llegadaActual()), MAX_AGE);
  } catch {}
}

export function leerProcedencia(): Procedencia | null {
  let saved: unknown = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {}
  const actual = (saved ?? llegadaActual()) as Record<string, unknown>;
  let primera: unknown = null;
  try {
    if (!rechazada()) primera = leerCookie();
  } catch {}
  return sanearProcedencia(primera ? { ...actual, primera } : actual);
}
