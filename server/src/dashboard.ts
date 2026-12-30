import { DASHBOARD_DAYS, SenderType, TicketStatus } from '@helpdesk/shared'
import type {
  DashboardQuery,
  DashboardResponse,
  TicketsOnDay,
} from '@helpdesk/shared'
import type { Prisma } from './generated/prisma/client.ts'
import type { Db } from './prisma.ts'

/** Statuses that count as done: the ticket needs nothing more from staff. */
const DONE_STATUSES = [TicketStatus.Resolved, TicketStatus.Closed]

/**
 * Resolved by the AI: done, with an AI reply and no staff reply. (A ticket an
 * agent reopened and answered counts as the agent's.)
 */
const aiResolved = {
  status: { in: DONE_STATUSES },
  AND: [
    { replies: { some: { senderType: SenderType.Ai } } },
    { replies: { none: { senderType: SenderType.Agent } } },
  ],
} satisfies Prisma.TicketWhereInput

/**
 * The dashboard's figures, over every ticket. Days in `ticketsPerDay` start
 * and end at midnight in `timeZone` (checked by `dashboardQuerySchema`);
 * "today" is the day `now` falls on there.
 */
export async function getDashboardStats(
  db: Db,
  { timeZone }: DashboardQuery,
  now: Date = new Date(),
): Promise<DashboardResponse> {
  const [totalTickets, openTickets, aiResolvedTickets, [average], perDay] =
    await db.$transaction([
      db.ticket.count(),
      db.ticket.count({ where: { status: TicketStatus.Open } }),
      db.ticket.count({ where: aiResolved }),
      // Prisma can't average a difference of dates; float8 comes back as a
      // number (or null without rows).
      db.$queryRaw<[{ ms: number | null }]>`
        SELECT (AVG(EXTRACT(EPOCH FROM ("resolvedAt" - "createdAt"))) * 1000)::float8 AS ms
        FROM "ticket"
        WHERE "resolvedAt" IS NOT NULL
          AND "status"::text IN ('resolved', 'closed')`,
      // Every day of the period (so empty days count 0), joined to the
      // tickets created on it. "createdAt" is stored as UTC without a zone:
      // read it as UTC, then take the date in `timeZone`.
      db.$queryRaw<TicketsOnDay[]>`
        WITH today AS (
          SELECT (${now.toISOString()}::timestamptz AT TIME ZONE ${timeZone})::date AS day
        ),
        days AS (
          SELECT generate_series(
            (SELECT day FROM today) - ${DASHBOARD_DAYS - 1}::int,
            (SELECT day FROM today),
            interval '1 day'
          )::date AS day
        )
        SELECT to_char(days.day, 'YYYY-MM-DD') AS date, COUNT(t.id)::int AS count
        FROM days
        LEFT JOIN "ticket" t
          ON (t."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date = days.day
        GROUP BY days.day
        ORDER BY days.day`,
    ])
  return {
    totalTickets,
    openTickets,
    aiResolvedTickets,
    aiResolvedPercent:
      totalTickets === 0 ? null : (aiResolvedTickets / totalTickets) * 100,
    averageResolutionMs: average?.ms ?? null,
    ticketsPerDay: perDay,
  }
}
