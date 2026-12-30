-- CreateEnum
CREATE TYPE "SenderType" AS ENUM ('agent', 'student');

-- AlterTable: every reply so far was written in the app by staff. The default
-- only fills those rows; new rows must give the sender type.
ALTER TABLE "ticket_reply" ADD COLUMN "senderType" "SenderType" NOT NULL DEFAULT 'agent';
ALTER TABLE "ticket_reply" ALTER COLUMN "senderType" DROP DEFAULT;
