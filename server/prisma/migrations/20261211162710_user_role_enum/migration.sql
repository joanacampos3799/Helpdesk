-- CreateEnum
CREATE TYPE "Role" AS ENUM ('admin', 'agent');

-- Convert the existing text column in place (keeps current roles).
-- Users without a role become agents.
UPDATE "user" SET "role" = 'agent' WHERE "role" IS NULL;

ALTER TABLE "user"
  ALTER COLUMN "role" TYPE "Role" USING "role"::"Role",
  ALTER COLUMN "role" SET DEFAULT 'agent',
  ALTER COLUMN "role" SET NOT NULL;
