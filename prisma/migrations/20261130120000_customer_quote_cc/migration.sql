-- AlterTable
ALTER TABLE "Customer" ADD COLUMN "quoteCcEmails" TEXT[] DEFAULT ARRAY[]::TEXT[];
