-- CreateTable
CREATE TABLE "Sauvegarde" (
    "id" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sauvegarde_pkey" PRIMARY KEY ("id")
);

