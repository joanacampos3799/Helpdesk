-- AlterEnum
ALTER TYPE "SenderType" ADD VALUE 'ai';

-- AlterTable
ALTER TABLE "ticket" ADD COLUMN     "aiResolving" BOOLEAN NOT NULL DEFAULT false;
