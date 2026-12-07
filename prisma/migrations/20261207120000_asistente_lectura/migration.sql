-- CreateTable
CREATE TABLE "AsistenteLectura" (
    "id" TEXT NOT NULL,
    "miembroId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "bodyHash" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "archivos" INTEGER NOT NULL,
    "paginas" INTEGER,
    "documentos" INTEGER,
    "costCents" INTEGER,
    "ms" INTEGER,
    "error" TEXT,
    "resultadoCifrado" BYTEA,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AsistenteLectura_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AsistenteLectura_miembroId_createdAt_idx" ON "AsistenteLectura"("miembroId", "createdAt");

-- CreateIndex
CREATE INDEX "AsistenteLectura_createdAt_idx" ON "AsistenteLectura"("createdAt");

-- CreateIndex
CREATE INDEX "AsistenteLectura_expiresAt_idx" ON "AsistenteLectura"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AsistenteLectura_miembroId_idempotencyKey_key" ON "AsistenteLectura"("miembroId", "idempotencyKey");

