// Enlaces ABSOLUTOS a documentos para emails, SMS y páginas: blob público → la URL
// tal cual; blob privado → el proxy /api/files con la credencial de quien lo abre.

import { fileLink, siteBase } from "@/lib/blob-store";
import { generateOrderToken } from "@/lib/order-token";

export function clientFileLink(url: string, reference: string, opts: { download?: boolean; base?: string } = {}): string {
  let token = "";
  try {
    token = generateOrderToken(reference);
  } catch {}
  return fileLink(url, { kind: "client", reference, token }, { download: opts.download, base: opts.base ?? siteBase() });
}

export function quoteFileLink(url: string, publicToken: string, opts: { download?: boolean; base?: string } = {}): string {
  return fileLink(url, { kind: "quote", token: publicToken }, { download: opts.download, base: opts.base ?? siteBase() });
}

export function collaboratorFileLink(url: string, accessToken: string, opts: { download?: boolean; base?: string } = {}): string {
  return fileLink(url, { kind: "collaborator", token: accessToken }, { download: opts.download, base: opts.base ?? siteBase() });
}

export function staffFileLink(url: string, opts: { download?: boolean; base?: string } = {}): string {
  return fileLink(url, { kind: "staff" }, { download: opts.download, base: opts.base ?? siteBase() });
}
