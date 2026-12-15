-- AlterTable
ALTER TABLE "Monitor" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
