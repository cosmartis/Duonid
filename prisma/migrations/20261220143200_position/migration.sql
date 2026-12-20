-- CreateTable
CREATE TABLE "PositionPartagee" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "precision" INTEGER NOT NULL,
    "debut" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finLe" TIMESTAMP(3) NOT NULL,
    "majLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PositionPartagee_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PositionPartagee_finLe_idx" ON "PositionPartagee"("finLe");

-- CreateIndex
CREATE UNIQUE INDEX "PositionPartagee_groupId_memberId_key" ON "PositionPartagee"("groupId", "memberId");

-- AddForeignKey
ALTER TABLE "PositionPartagee" ADD CONSTRAINT "PositionPartagee_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CoparentGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
