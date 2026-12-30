-- Replies no longer record which staff member wrote them; `senderType` says
-- whether a reply is staff's or the student's.

-- DropForeignKey
ALTER TABLE "ticket_reply" DROP CONSTRAINT "ticket_reply_authorId_fkey";

-- AlterTable
ALTER TABLE "ticket_reply" DROP COLUMN "authorId";
