-- Tickets without a sender name take their email address as the name.
UPDATE "ticket" SET "senderName" = "senderEmail" WHERE "senderName" IS NULL;

-- AlterTable
ALTER TABLE "ticket" ALTER COLUMN "senderName" SET NOT NULL,
ALTER COLUMN "category" SET DEFAULT 'general_question';
