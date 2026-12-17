/*
  Warnings:

  - The `status` column on the `Store` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "StoreStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- AlterTable
ALTER TABLE "Store" DROP COLUMN "status",
ADD COLUMN     "status" "StoreStatus" NOT NULL DEFAULT 'ACTIVE';
