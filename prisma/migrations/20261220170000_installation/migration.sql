-- AlterTable
ALTER TABLE "Envoi" ADD COLUMN     "canal" TEXT;

-- CreateTable
CREATE TABLE "PushAbonnement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dernierLe" TIMESTAMP(3),

    CONSTRAINT "PushAbonnement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgendaLien" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoqueLe" TIMESTAMP(3),
    "dernierLe" TIMESTAMP(3),

    CONSTRAINT "AgendaLien_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushAbonnement_endpoint_key" ON "PushAbonnement"("endpoint");

-- CreateIndex
CREATE INDEX "PushAbonnement_userId_idx" ON "PushAbonnement"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AgendaLien_tokenHash_key" ON "AgendaLien"("tokenHash");

-- CreateIndex
CREATE INDEX "AgendaLien_memberId_idx" ON "AgendaLien"("memberId");

