import type { TicketCategory } from '@helpdesk/shared'
import type { TicketClassifier } from './ai.ts'
import type { Db } from './prisma.ts'

/** pg-boss queue of tickets waiting for the AI to pick their category. */
export const CLASSIFY_TICKET_QUEUE = 'classify-ticket'

/**
 * Where a classification job goes once its retries are used up, so it can be
 * looked at (or redriven) later. Its ticket stays uncategorized for an agent.
 */
export const CLASSIFY_TICKET_FAILED_QUEUE = 'classify-ticket-failed'

/** The data of a `CLASSIFY_TICKET_QUEUE` job. */
export interface ClassifyTicketJob {
  ticketId: number
}

/** Queues a new ticket for classification; resolves once it is queued. */
export type QueueTicketClassification = (ticketId: number) => Promise<void>

/**
 * Asks the AI for the category of ticket `ticketId` and saves it, unless the
 * ticket already has one (an agent chose it in the meantime: theirs wins) or
 * no longer exists. Resolves to the saved category, or null if nothing was
 * saved. Rejects if the AI fails, so the job is retried.
 */
export async function classifyTicket(
  db: Db,
  classify: TicketClassifier,
  ticketId: number,
): Promise<TicketCategory | null> {
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    select: { subject: true, body: true, category: true },
  })
  if (!ticket || ticket.category !== null) return null
  const category = await classify(ticket)
  // Only if still uncategorized: an agent may have set it during the AI call.
  const { count } = await db.ticket.updateMany({
    where: { id: ticketId, category: null },
    data: { category },
  })
  return count > 0 ? category : null
}
