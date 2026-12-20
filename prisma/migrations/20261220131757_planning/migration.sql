-- CreateEnum
CREATE TYPE "DemandeType" AS ENUM ('RYTHME', 'ECHANGE', 'PERIODE');

-- CreateEnum
CREATE TYPE "DemandeStatut" AS ENUM ('PROPOSEE', 'ACCEPTEE', 'REFUSEE', 'ANNULEE');

-- AlterTable
ALTER TABLE "CoparentGroup" ADD COLUMN     "schoolRegion" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "couleurAutre" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "couleurMoi" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PlanningDemande" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "type" "DemandeType" NOT NULL,
    "statut" "DemandeStatut" NOT NULL DEFAULT 'PROPOSEE',
    "proposeeParId" TEXT NOT NULL,
    "reponduParId" TEXT,
    "reponduLe" TIMESTAMP(3),
    "annuleeLe" TIMESTAMP(3),
    "relances" INTEGER NOT NULL DEFAULT 0,
    "derniereRelance" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rythmeType" TEXT,
    "debut" TEXT,
    "parentAId" TEXT,
    "impairesPourA" BOOLEAN,
    "jours" TEXT[],
    "relaisHeure" TEXT,
    "relaisLieu" TEXT,
    "premiereNuit" TEXT,
    "derniereNuit" TEXT,
    "mode" TEXT,
    "parentId" TEXT,
    "relais" TEXT,
    "libelle" TEXT,
    "nuit" TEXT,

    CONSTRAINT "PlanningDemande_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vacances" (
    "id" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "region" TEXT,
    "groupId" TEXT,
    "libelle" TEXT NOT NULL,
    "anneeScolaire" TEXT,
    "premiereNuit" TEXT NOT NULL,
    "derniereNuit" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vacances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanningDemande_groupId_statut_idx" ON "PlanningDemande"("groupId", "statut");

-- CreateIndex
CREATE INDEX "Vacances_countryCode_region_idx" ON "Vacances"("countryCode", "region");

-- CreateIndex
CREATE INDEX "Vacances_groupId_idx" ON "Vacances"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "Vacances_countryCode_region_libelle_anneeScolaire_source_gr_key" ON "Vacances"("countryCode", "region", "libelle", "anneeScolaire", "source", "groupId");

-- AddForeignKey
ALTER TABLE "PlanningDemande" ADD CONSTRAINT "PlanningDemande_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vacances" ADD CONSTRAINT "Vacances_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Les nuits sont des dates civiles AAAA-MM-JJ.
ALTER TABLE "PlanningDemande" ADD CONSTRAINT "demande_dates_civiles" CHECK (
  ("debut" IS NULL OR "debut" ~ '^\d{4}-\d{2}-\d{2}$') AND
  ("premiereNuit" IS NULL OR "premiereNuit" ~ '^\d{4}-\d{2}-\d{2}$') AND
  ("derniereNuit" IS NULL OR "derniereNuit" ~ '^\d{4}-\d{2}-\d{2}$') AND
  ("relais" IS NULL OR "relais" ~ '^\d{4}-\d{2}-\d{2}$') AND
  ("nuit" IS NULL OR "nuit" ~ '^\d{4}-\d{2}-\d{2}$')
);
-- Une réponse est définitive : une demande acceptée ou refusée ne revient jamais en arrière.
CREATE OR REPLACE FUNCTION demande_reponse_definitive() RETURNS trigger AS $$
BEGIN
  IF OLD."statut" IN ('ACCEPTEE', 'REFUSEE', 'ANNULEE') AND NEW."statut" <> OLD."statut" THEN
    RAISE EXCEPTION 'Une demande déjà traitée ne change plus de statut';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER demande_reponse_definitive BEFORE UPDATE ON "PlanningDemande"
  FOR EACH ROW EXECUTE FUNCTION demande_reponse_definitive();
