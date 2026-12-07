import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export const RESULTADO_TTL_MS = 60 * 60 * 1000;
const VERSION = 1;

/** AES-256 key derived (HKDF-SHA256) from MOTOR_ASISTENTE_SECRET: rotating the secret also makes pending results unreadable. */
export function claveResultado(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "tjnet-motor-asistente", "resultado-v1", 32));
}

/** version (1) | iv (12) | tag (16) | ciphertext; the row id is the AAD, so a blob cannot be moved to another row. */
export function cifrar(data: unknown, key: Buffer, aad: string): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ct]));
}

export function descifrar<T>(blob: Uint8Array, key: Buffer, aad: string): T {
  const b = Buffer.from(blob);
  if (b.length < 29 || b[0] !== VERSION) throw new Error("resultado cifrado no reconocido");
  const decipher = createDecipheriv("aes-256-gcm", key, b.subarray(1, 13));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(b.subarray(13, 29));
  return JSON.parse(Buffer.concat([decipher.update(b.subarray(29)), decipher.final()]).toString("utf8")) as T;
}

export const caducaEn = (createdAt: Date) => new Date(createdAt.getTime() + RESULTADO_TTL_MS);
export const caducada = (expiresAt: Date, now: Date) => now.getTime() >= expiresAt.getTime();
