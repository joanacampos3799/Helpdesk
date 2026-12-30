-- AI statuses replace the aiResolving flag: `new` (waiting for the AI) and
-- `processing` (the AI is answering). Tickets that were still flagged are
-- open already, so dropping the column hands them to the agents.

-- AlterEnum
ALTER TYPE "TicketStatus" ADD VALUE 'new' BEFORE 'open';
ALTER TYPE "TicketStatus" ADD VALUE 'processing' BEFORE 'open';

-- AlterTable
ALTER TABLE "ticket" DROP COLUMN "aiResolving";
