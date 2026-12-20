-- CreateEnum
CREATE TYPE "VisibiliteDocument" AS ENUM ('PRIVE', 'PARTAGE');

-- AlterTable
ALTER TABLE "CoparentGroup" ADD COLUMN     "quotaDocumentsMo" INTEGER NOT NULL DEFAULT 200;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "docsCodeExpire" TIMESTAMP(3),
ADD COLUMN     "docsCodeHash" TEXT,
ADD COLUMN     "docsEchecs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "docsVerifieLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "proprietaireId" TEXT NOT NULL,
    "childId" TEXT,
    "type" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "expireLe" TEXT,
    "visibilite" "VisibiliteDocument" NOT NULL DEFAULT 'PRIVE',
    "cleStockage" TEXT,
    "cleChiffree" TEXT,
    "taille" INTEGER NOT NULL,
    "pages" INTEGER NOT NULL,
    "rappel3mLe" TIMESTAMP(3),
    "rappel1mLe" TIMESTAMP(3),
    "supprimeLe" TIMESTAMP(3),
    "effaceLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentEvenement" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "memberId" TEXT,
    "action" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentEvenement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LienDocument" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "creeParId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "destinataire" TEXT NOT NULL,
    "but" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "ouverturesMax" INTEGER NOT NULL,
    "ouvertures" INTEGER NOT NULL DEFAULT 0,
    "echecs" INTEGER NOT NULL DEFAULT 0,
    "annuleLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LienDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Document_groupId_idx" ON "Document"("groupId");

-- CreateIndex
CREATE INDEX "DocumentEvenement_documentId_createdAt_idx" ON "DocumentEvenement"("documentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LienDocument_tokenHash_key" ON "LienDocument"("tokenHash");

-- CreateIndex
CREATE INDEX "LienDocument_documentId_idx" ON "LienDocument"("documentId");

-- Journal des documents : ajout seul.
CREATE TRIGGER document_evenement_ajout_seul
  BEFORE UPDATE OR DELETE ON "DocumentEvenement"
  FOR EACH ROW EXECUTE FUNCTION journal_append_only();
