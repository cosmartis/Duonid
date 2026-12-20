-- CreateEnum
CREATE TYPE "StatutPaiementParent" AS ENUM ('EN_ATTENTE', 'PAYE', 'ECHOUE');

-- CreateTable
CREATE TABLE "CompteReception" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fournisseur" TEXT NOT NULL,
    "fournisseurId" TEXT NOT NULL,
    "pays" TEXT NOT NULL,
    "pret" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompteReception_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaiementParent" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "deId" TEXT NOT NULL,
    "aId" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "statut" "StatutPaiementParent" NOT NULL DEFAULT 'EN_ATTENTE',
    "fournisseurId" TEXT,
    "remboursementId" TEXT,
    "payeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaiementParent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CompteReception_userId_key" ON "CompteReception"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CompteReception_fournisseurId_key" ON "CompteReception"("fournisseurId");

-- CreateIndex
CREATE UNIQUE INDEX "PaiementParent_fournisseurId_key" ON "PaiementParent"("fournisseurId");

-- CreateIndex
CREATE UNIQUE INDEX "PaiementParent_remboursementId_key" ON "PaiementParent"("remboursementId");

-- CreateIndex
CREATE INDEX "PaiementParent_groupId_idx" ON "PaiementParent"("groupId");

