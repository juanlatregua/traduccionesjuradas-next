-- CreateTable
CREATE TABLE "AsistenteUsoMensual" (
    "mes" TEXT NOT NULL,
    "lecturas" INTEGER NOT NULL DEFAULT 0,
    "errores" INTEGER NOT NULL DEFAULT 0,
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "ms" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AsistenteUsoMensual_pkey" PRIMARY KEY ("mes")
);
