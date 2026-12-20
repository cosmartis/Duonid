-- CreateEnum
CREATE TYPE "FormuleAbonnement" AS ENUM ('FAMILLE_MENSUEL', 'PARENT_MENSUEL', 'FAMILLE_ANNUEL');

-- CreateEnum
CREATE TYPE "StatutAbonnement" AS ENUM ('EN_ATTENTE', 'PROGRAMME', 'ACTIF', 'TERMINE');

-- AlterTable
ALTER TABLE "CoparentGroup" ADD COLUMN     "essaiFin" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Abonnement" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "formule" "FormuleAbonnement" NOT NULL,
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "pays" TEXT NOT NULL,
    "statut" "StatutAbonnement" NOT NULL DEFAULT 'EN_ATTENTE',
    "debutPrevu" TIMESTAMP(3),
    "debutPeriode" TIMESTAMP(3),
    "finPeriode" TIMESTAMP(3),
    "arretFinPeriode" BOOLEAN NOT NULL DEFAULT false,
    "arretDemandeLe" TIMESTAMP(3),
    "partageProposeLe" TIMESTAMP(3),
    "remplaceId" TEXT,
    "fournisseur" TEXT NOT NULL,
    "clientId" TEXT,
    "fournisseurId" TEXT,
    "preavisEnvoyeLe" TIMESTAMP(3),
    "termineLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Abonnement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaiementAbonnement" (
    "id" TEXT NOT NULL,
    "abonnementId" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "periodeDebut" TIMESTAMP(3),
    "periodeFin" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaiementAbonnement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvenementPaiement" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "recuLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvenementPaiement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Abonnement_fournisseurId_key" ON "Abonnement"("fournisseurId");

-- CreateIndex
CREATE INDEX "Abonnement_groupId_statut_idx" ON "Abonnement"("groupId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "PaiementAbonnement_reference_key" ON "PaiementAbonnement"("reference");

-- AddForeignKey
ALTER TABLE "Abonnement" ADD CONSTRAINT "Abonnement_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaiementAbonnement" ADD CONSTRAINT "PaiementAbonnement_abonnementId_fkey" FOREIGN KEY ("abonnementId") REFERENCES "Abonnement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Groupes existants : essai de 7 jours à partir de leur création.
UPDATE "CoparentGroup" SET "essaiFin" = "createdAt" + interval '7 days' WHERE "essaiFin" IS NULL;

ALTER TABLE "Abonnement" ADD CONSTRAINT abonnement_montant CHECK ("montant" > 0);

-- Paiements : journal non modifiable.
CREATE OR REPLACE FUNCTION paiement_abonnement_fige() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Un paiement enregistré ne change plus';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER paiement_abonnement_fige BEFORE UPDATE ON "PaiementAbonnement" FOR EACH ROW EXECUTE FUNCTION paiement_abonnement_fige();
