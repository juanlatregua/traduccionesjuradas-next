-- Líneas por verificar (partición dudosa) y precio pactado por cliente. Aditiva: sin datos.
ALTER TABLE "QuoteLine" ADD COLUMN "verifyReasons" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "CustomerRate" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "sourceLang" TEXT NOT NULL,
    "targetLang" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "apostille" BOOLEAN,
    "pages" INTEGER,
    "cents" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerRate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CustomerRate_customerId_idx" ON "CustomerRate"("customerId");

ALTER TABLE "CustomerRate" ADD CONSTRAINT "CustomerRate_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
