import { NextResponse } from "next/server";
import { sinCache } from "@/lib/motor-asistente/peticion.ts";
import { prisma } from "@/lib/prisma";
import { bodyHash, checkAuth, secretosAsistente, checkHeaders, esRechazo, parseBody, type Rechazo } from "@/lib/motor-asistente/peticion.ts";
import { decidirCupo } from "@/lib/motor-asistente/cupos.ts";
import { caducaEn } from "@/lib/motor-asistente/cifrado.ts";
import { DescargaError, descargarTodo, enSegundoPlano, motorListo, procesar, usoDe } from "@/lib/motor-asistente/server.ts";

export const runtime = "nodejs";
export const preferredRegion = "fra1";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const fail = (r: Rechazo, headers?: Record<string, string>) => {
  const { status, ...body } = r;
  return NextResponse.json(body, { status, headers });
};

const isUniqueViolation = (err: unknown) => String((err as { code?: string })?.code ?? "") === "P2002";

async function postHandler(req: Request) {
  const receivedAt = Date.now();
  const auth = checkAuth(req.headers.get("authorization"), secretosAsistente());
  if (auth) return fail(auth);
  const headers = checkHeaders((n) => req.headers.get(n));
  if (esRechazo(headers)) return fail(headers);
  const peticion = parseBody(await req.text());
  if (esRechazo(peticion)) return fail(peticion);
  const { miembroId, idempotencyKey } = headers;
  const hash = bodyHash(peticion);

  const repetida = async () => {
    const prev = await prisma.asistenteLectura.findUnique({ where: { miembroId_idempotencyKey: { miembroId, idempotencyKey } }, select: { id: true, estado: true, bodyHash: true } });
    if (!prev) return null;
    if (prev.bodyHash !== hash) return fail({ status: 409, error: "Esa Idempotency-Key ya se usó con otro cuerpo." });
    return NextResponse.json({ id: prev.id, estado: prev.estado }, { status: 202 });
  };
  const prev = await repetida();
  if (prev) return prev;

  const noListo = motorListo();
  if (noListo) return fail(noListo, { "Retry-After": "45" });

  const now = new Date(receivedAt);
  const exceso = decidirCupo(await usoDe(miembroId, now), now);
  if (exceso) return fail(exceso, { "Retry-After": String(exceso.retryAfter) });

  let id: string;
  try {
    const row = await prisma.asistenteLectura.create({
      data: { miembroId, idempotencyKey, bodyHash: hash, estado: "en_cola", archivos: peticion.archivos.length, expiresAt: caducaEn(now) },
      select: { id: true },
    });
    id = row.id;
  } catch (err) {
    if (isUniqueViolation(err)) return (await repetida()) ?? fail({ status: 503, error: "Inténtalo de nuevo." }, { "Retry-After": "5" });
    throw err;
  }

  let files;
  try {
    files = await descargarTodo(peticion);
  } catch (err) {
    await prisma.asistenteLectura.delete({ where: { id } }).catch(() => {});
    if (err instanceof DescargaError) return fail({ status: err.status, error: err.message, ...err.extra });
    throw err;
  }

  const job = procesar(id, files, peticion, receivedAt).catch((err) => console.error("[motor-asistente] procesar", id, err));
  if (!enSegundoPlano(job) && process.env.VERCEL) await job;
  return NextResponse.json({ id, estado: "en_cola" }, { status: 202 });
}

export const POST = sinCache(postHandler);
