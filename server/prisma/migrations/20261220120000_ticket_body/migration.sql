-- Rename the student columns (keeps their data).
ALTER TABLE "ticket" RENAME COLUMN "studentEmail" TO "senderEmail";
ALTER TABLE "ticket" RENAME COLUMN "studentName" TO "senderName";

-- Add the body columns. Existing tickets take their body from their first
-- inbound message, before the message table is dropped.
ALTER TABLE "ticket" ADD COLUMN "body" TEXT,
ADD COLUMN "bodyHtml" TEXT;

UPDATE "ticket" t SET "body" = COALESCE((
  SELECT m."body" FROM "message" m
  WHERE m."ticketId" = t."id" AND m."direction" = 'inbound'
  ORDER BY m."sentAt", m."id"
  LIMIT 1
), '');

ALTER TABLE "ticket" ALTER COLUMN "body" SET NOT NULL;

-- DropTable
DROP TABLE "message";

-- DropEnum
DROP TYPE "MessageDirection";
