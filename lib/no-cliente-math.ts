// Decisión PURA de «no es cliente» (sin imports de servidor: se testea con node --test).
export type NoClienteSet = { emails: Set<string>; phones: Set<string>; casos: Set<string> };

export function esNoCliente(set: NoClienteSet, o: { email?: string | null; phone?: string | null; casoId?: string | null }): boolean {
  const email = String(o.email || "").trim().toLowerCase();
  const digits = String(o.phone || "").replace(/\D/g, "");
  const phone9 = digits.length >= 9 ? digits.slice(-9) : "";
  return (!!email && !/@whatsapp\.local$/.test(email) && set.emails.has(email)) || (!!phone9 && set.phones.has(phone9)) || (!!o.casoId && set.casos.has(o.casoId));
}
