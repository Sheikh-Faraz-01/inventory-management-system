/*
  Warnings:

  - You are about to drop the column `fileHash` on the `ImportSession` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "ImportSession_tenantId_fileHash_key";

-- DropIndex
DROP INDEX "Product_tenantId_barcode_key";

-- DropIndex
DROP INDEX "Product_tenantId_sku_key";

-- Enforce case-insensitive, trimmed SKU uniqueness per tenant
CREATE UNIQUE INDEX "Product_tenantId_sku_ci_key"
ON "Product" ("tenantId", LOWER(BTRIM("sku")));

-- AlterTable
ALTER TABLE "ImportSession" DROP COLUMN "fileHash";

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "brand" TEXT,
ALTER COLUMN "quantity" DROP DEFAULT;


