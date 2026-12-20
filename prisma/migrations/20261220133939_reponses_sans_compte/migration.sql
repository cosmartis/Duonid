-- AlterTable
ALTER TABLE "GroupMember" ADD COLUMN     "emailVerifie" TEXT,
ADD COLUMN     "emailVerifieLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ReponseLien" (
    "id" TEXT NOT NULL,
    "demandeId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "email" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "partageLe" TIMESTAMP(3),
    "vuLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReponseLien_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppareilReconnu" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppareilReconnu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodeLien" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "ipHash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodeLien_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Envoi" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "demandeId" TEXT,
    "memberId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "prevuPour" TIMESTAMP(3) NOT NULL,
    "enCoursDepuis" TIMESTAMP(3),
    "envoyeLe" TIMESTAMP(3),
    "echecs" INTEGER NOT NULL DEFAULT 0,
    "echecDefinitif" TIMESTAMP(3),
    "annuleLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Envoi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArretEmail" (
    "emailHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArretEmail_pkey" PRIMARY KEY ("emailHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReponseLien_tokenHash_key" ON "ReponseLien"("tokenHash");

-- CreateIndex
CREATE INDEX "ReponseLien_demandeId_idx" ON "ReponseLien"("demandeId");

-- CreateIndex
CREATE INDEX "ReponseLien_memberId_idx" ON "ReponseLien"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "AppareilReconnu_tokenHash_key" ON "AppareilReconnu"("tokenHash");

-- CreateIndex
CREATE INDEX "AppareilReconnu_memberId_idx" ON "AppareilReconnu"("memberId");

-- CreateIndex
CREATE INDEX "CodeLien_memberId_createdAt_idx" ON "CodeLien"("memberId", "createdAt");

-- CreateIndex
CREATE INDEX "CodeLien_email_createdAt_idx" ON "CodeLien"("email", "createdAt");

-- CreateIndex
CREATE INDEX "CodeLien_ipHash_createdAt_idx" ON "CodeLien"("ipHash", "createdAt");

-- CreateIndex
CREATE INDEX "Envoi_prevuPour_idx" ON "Envoi"("prevuPour");

-- CreateIndex
CREATE INDEX "Envoi_demandeId_idx" ON "Envoi"("demandeId");

-- CreateIndex
CREATE INDEX "Envoi_groupId_createdAt_idx" ON "Envoi"("groupId", "createdAt");

-- AddForeignKey
ALTER TABLE "ReponseLien" ADD CONSTRAINT "ReponseLien_demandeId_fkey" FOREIGN KEY ("demandeId") REFERENCES "PlanningDemande"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Envoi" ADD CONSTRAINT "Envoi_demandeId_fkey" FOREIGN KEY ("demandeId") REFERENCES "PlanningDemande"("id") ON DELETE CASCADE ON UPDATE CASCADE;
