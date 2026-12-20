-- AlterTable
ALTER TABLE "Envoi" ADD COLUMN     "messageId" TEXT;

-- CreateTable
CREATE TABLE "Activite" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "childId" TEXT,
    "titre" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "hebdo" BOOLEAN NOT NULL DEFAULT false,
    "heure" TEXT,
    "lieu" TEXT,
    "affaires" TEXT,
    "creeParId" TEXT NOT NULL,
    "retireeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Activite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Devoir" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "pourLe" TEXT NOT NULL,
    "faitLe" TIMESTAMP(3),
    "faitParId" TEXT,
    "creeParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Devoir_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InfoEnfant" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "valeur" TEXT NOT NULL,
    "modifieParId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InfoEnfant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "auteurId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "luLe" TIMESTAMP(3),
    "reponduLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Activite_groupId_idx" ON "Activite"("groupId");

-- CreateIndex
CREATE INDEX "Devoir_groupId_idx" ON "Devoir"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "InfoEnfant_childId_cle_key" ON "InfoEnfant"("childId", "cle");

-- CreateIndex
CREATE INDEX "Message_groupId_createdAt_idx" ON "Message"("groupId", "createdAt");

-- AddForeignKey
ALTER TABLE "Envoi" ADD CONSTRAINT "Envoi_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activite" ADD CONSTRAINT "Activite_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devoir" ADD CONSTRAINT "Devoir_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InfoEnfant" ADD CONSTRAINT "InfoEnfant_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
