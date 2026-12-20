-- AlterTable
ALTER TABLE "User" ADD COLUMN     "iaConsentLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MessageIA" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "contenu" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageIA_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageIA" (
    "groupId" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "appels" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UsageIA_pkey" PRIMARY KEY ("groupId","mois")
);

-- CreateIndex
CREATE INDEX "MessageIA_memberId_groupId_createdAt_idx" ON "MessageIA"("memberId", "groupId", "createdAt");
