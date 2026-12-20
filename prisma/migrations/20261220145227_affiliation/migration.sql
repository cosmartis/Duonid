-- CreateEnum
CREATE TYPE "StatutAffilie" AS ENUM ('CANDIDAT', 'VALIDE', 'REFUSE', 'SUSPENDU');

-- CreateEnum
CREATE TYPE "StatutCommission" AS ENUM ('EN_ATTENTE', 'PAYABLE', 'VERSEE', 'ANNULEE');

-- AlterTable
ALTER TABLE "PaiementAbonnement" ADD COLUMN     "taxe" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "RemboursementAbonnement" (
    "id" TEXT NOT NULL,
    "paiementId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "motif" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemboursementAbonnement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Affilie" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "statut" "StatutAffilie" NOT NULL DEFAULT 'CANDIDAT',
    "nomPublic" TEXT NOT NULL,
    "statutEntreprise" TEXT NOT NULL,
    "numeroEntreprise" TEXT,
    "site" TEXT NOT NULL,
    "paiementChiffre" TEXT,
    "conditionsVersion" TEXT NOT NULL,
    "conditionsAccepteesLe" TIMESTAMP(3) NOT NULL,
    "tauxBp" INTEGER,
    "dureeMois" INTEGER,
    "ipHash" TEXT,
    "raison" TEXT,
    "decideLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Affilie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClicAffilie" (
    "id" TEXT NOT NULL,
    "affilieId" TEXT NOT NULL,
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClicAffilie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisiteAffilie" (
    "userId" TEXT NOT NULL,
    "affilieId" TEXT NOT NULL,
    "le" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisiteAffilie_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AbonneAffilie" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "affilieId" TEXT NOT NULL,
    "tauxBp" INTEGER NOT NULL,
    "dureeMois" INTEGER,
    "bloque" BOOLEAN NOT NULL DEFAULT false,
    "raison" TEXT,
    "rattacheLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbonneAffilie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionAffilie" (
    "id" TEXT NOT NULL,
    "affilieId" TEXT NOT NULL,
    "paiementId" TEXT NOT NULL,
    "correctionDe" TEXT,
    "baseHT" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "tauxBp" INTEGER NOT NULL,
    "montant" INTEGER NOT NULL,
    "statut" "StatutCommission" NOT NULL DEFAULT 'EN_ATTENTE',
    "payableLe" TIMESTAMP(3) NOT NULL,
    "versementId" TEXT,
    "raison" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommissionAffilie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VersementAffilie" (
    "id" TEXT NOT NULL,
    "affilieId" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "payeLe" TIMESTAMP(3),
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VersementAffilie_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RemboursementAbonnement_reference_key" ON "RemboursementAbonnement"("reference");

-- CreateIndex
CREATE INDEX "RemboursementAbonnement_paiementId_idx" ON "RemboursementAbonnement"("paiementId");

-- CreateIndex
CREATE UNIQUE INDEX "Affilie_userId_key" ON "Affilie"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Affilie_code_key" ON "Affilie"("code");

-- CreateIndex
CREATE INDEX "ClicAffilie_affilieId_createdAt_idx" ON "ClicAffilie"("affilieId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AbonneAffilie_userId_key" ON "AbonneAffilie"("userId");

-- CreateIndex
CREATE INDEX "AbonneAffilie_affilieId_idx" ON "AbonneAffilie"("affilieId");

-- CreateIndex
CREATE INDEX "CommissionAffilie_affilieId_statut_idx" ON "CommissionAffilie"("affilieId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "CommissionAffilie_paiementId_correctionDe_key" ON "CommissionAffilie"("paiementId", "correctionDe");

-- CreateIndex
CREATE UNIQUE INDEX "VersementAffilie_affilieId_mois_devise_key" ON "VersementAffilie"("affilieId", "mois", "devise");

-- Remboursements d'abonnement : ajout seul.
CREATE TRIGGER remboursement_abonnement_ajout_seul
  BEFORE UPDATE OR DELETE ON "RemboursementAbonnement"
  FOR EACH ROW EXECUTE FUNCTION journal_append_only();
