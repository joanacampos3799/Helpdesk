-- When a ticket was resolved or closed, for the dashboard's average
-- resolution time. Tickets already resolved or closed get their last update
-- time: the closest record there is of when that happened.

-- AlterTable
ALTER TABLE "ticket" ADD COLUMN "resolvedAt" TIMESTAMP(3);

UPDATE "ticket" SET "resolvedAt" = "updatedAt" WHERE "status" IN ('resolved', 'closed');
