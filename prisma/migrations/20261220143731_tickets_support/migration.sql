-- CreateTable
CREATE TABLE "TicketSupport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketSupport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TicketSupport_userId_createdAt_idx" ON "TicketSupport"("userId", "createdAt");
