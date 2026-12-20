-- DropIndex
DROP INDEX "CommissionAffilie_paiementId_correctionDe_key";

-- AlterTable
ALTER TABLE "CommissionAffilie" ADD COLUMN     "cle" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "CommissionAffilie_cle_key" ON "CommissionAffilie"("cle");

