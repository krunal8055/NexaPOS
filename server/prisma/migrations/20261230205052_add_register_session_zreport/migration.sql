-- CreateTable
CREATE TABLE "RegisterSession" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openingFloat" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegisterSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ZReport" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL,
    "transactionCount" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RegisterSession_storeId_registerId_status_idx" ON "RegisterSession"("storeId", "registerId", "status");

-- CreateIndex
CREATE INDEX "RegisterSession_openedAt_idx" ON "RegisterSession"("openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ZReport_sessionId_key" ON "ZReport"("sessionId");

-- CreateIndex
CREATE INDEX "ZReport_storeId_registerId_idx" ON "ZReport"("storeId", "registerId");

-- CreateIndex
CREATE INDEX "ZReport_closedAt_idx" ON "ZReport"("closedAt");

-- AddForeignKey
ALTER TABLE "ZReport" ADD CONSTRAINT "ZReport_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "RegisterSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
