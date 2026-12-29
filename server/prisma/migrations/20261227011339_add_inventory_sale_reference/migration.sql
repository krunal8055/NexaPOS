/*
  Warnings:

  - A unique constraint covering the columns `[saleId,productId]` on the table `InventoryMovement` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "InventoryMovement" ADD COLUMN     "saleId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "InventoryMovement_saleId_productId_key" ON "InventoryMovement"("saleId", "productId");
