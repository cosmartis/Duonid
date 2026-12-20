-- CreateTable
CREATE TABLE "Depense" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "payeParId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "deviseGroupe" TEXT NOT NULL,
    "taux" TEXT,
    "tauxSource" TEXT,
    "tauxDate" TEXT,
    "montantGroupe" INTEGER,
    "partAutreBp" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "mensuelle" BOOLEAN NOT NULL DEFAULT false,
    "origineId" TEXT,
    "arreteeLe" TIMESTAMP(3),
    "ticketCle" TEXT,
    "statut" "DemandeStatut" NOT NULL DEFAULT 'PROPOSEE',
    "reponduParId" TEXT,
    "reponduLe" TIMESTAMP(3),
    "annuleeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Depense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Remboursement" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "deId" TEXT NOT NULL,
    "aId" TEXT NOT NULL,
    "montant" INTEGER NOT NULL,
    "devise" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "statut" "DemandeStatut" NOT NULL DEFAULT 'PROPOSEE',
    "reponduLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Remboursement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Depense_groupId_statut_idx" ON "Depense"("groupId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "Depense_origineId_date_key" ON "Depense"("origineId", "date");

-- CreateIndex
CREATE INDEX "Remboursement_groupId_statut_idx" ON "Remboursement"("groupId", "statut");

-- AddForeignKey
ALTER TABLE "Depense" ADD CONSTRAINT "Depense_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remboursement" ADD CONSTRAINT "Remboursement_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Montants en entiers positifs, dates civiles, parts entre 0 et 100 %.
ALTER TABLE "Depense" ADD CONSTRAINT depense_montant CHECK ("montant" > 0 AND "partAutreBp" BETWEEN 0 AND 10000 AND "date" ~ '^\d{4}-\d{2}-\d{2}$');
ALTER TABLE "Remboursement" ADD CONSTRAINT remboursement_montant CHECK ("montant" > 0 AND "date" ~ '^\d{4}-\d{2}-\d{2}$');

-- Une dépense acceptée ne change plus : ni montant, ni taux, ni part. Seul l'arrêt d'une dépense mensuelle est permis.
CREATE OR REPLACE FUNCTION depense_figee() RETURNS trigger AS $$
BEGIN
  IF OLD."statut" IN ('ACCEPTEE', 'REFUSEE', 'ANNULEE') AND (
    NEW."statut" <> OLD."statut" OR NEW."montant" <> OLD."montant" OR NEW."devise" <> OLD."devise"
    OR NEW."montantGroupe" IS DISTINCT FROM OLD."montantGroupe" OR NEW."taux" IS DISTINCT FROM OLD."taux"
    OR NEW."partAutreBp" <> OLD."partAutreBp" OR NEW."payeParId" <> OLD."payeParId" OR NEW."date" <> OLD."date"
  ) THEN
    RAISE EXCEPTION 'Une dépense traitée ne change plus';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER depense_figee BEFORE UPDATE ON "Depense" FOR EACH ROW EXECUTE FUNCTION depense_figee();

CREATE OR REPLACE FUNCTION remboursement_fige() RETURNS trigger AS $$
BEGIN
  IF OLD."statut" IN ('ACCEPTEE', 'REFUSEE', 'ANNULEE') AND (NEW."statut" <> OLD."statut" OR NEW."montant" <> OLD."montant") THEN
    RAISE EXCEPTION 'Un remboursement traité ne change plus';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER remboursement_fige BEFORE UPDATE ON "Remboursement" FOR EACH ROW EXECUTE FUNCTION remboursement_fige();
