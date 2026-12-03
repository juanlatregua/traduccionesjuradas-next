// Vercel Blob sirve el fichero como adjunto con ?download=1; el atributo
// `download` de <a> no funciona entre dominios. Un blob privado va por el proxy.
import { blobAccessOfHost, staffFileHref } from "./blob-hosts.ts";

export function blobDownloadUrl(url: string): string {
  try {
    const u = new URL(url);
    const access = blobAccessOfHost(u.hostname);
    if (access === "private") return staffFileHref(url, true);
    if (!access) return url;
    u.searchParams.set("download", "1");
    return u.toString();
  } catch {
    return url;
  }
}
