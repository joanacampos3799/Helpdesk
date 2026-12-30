import { PgBoss } from 'pg-boss'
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

export interface ClassificationJobs {
  /** Queues a ticket; the worker classifies it in the background. */
  queue: QueueTicketClassification
  /** Stops the worker (waiting for a running job) and closes the connection. */
  stop: () => Promise<void>
}

/**
 * Starts pg-boss on `connectionString` (it keeps its job tables in its own
 * `pgboss` schema, outside Prisma's), creates the queues and runs the worker
 * in this process. A failed job is retried 3 times with exponential backoff
 * (30 s, 1 min, 2 min, roughly), then moved to `CLASSIFY_TICKET_FAILED_QUEUE`.
 */
export async function startClassificationJobs({
  connectionString,
  db,
  classify,
}: {
  connectionString: string
  db: Db
  classify: TicketClassifier
}): Promise<ClassificationJobs> {
  const boss = new PgBoss(connectionString)
  boss.on('error', (err) => console.error('pg-boss error', err))
  await boss.start()

  await boss.createQueue(CLASSIFY_TICKET_FAILED_QUEUE)
  await boss.createQueue(CLASSIFY_TICKET_QUEUE, {
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    // Longer than the AI call's own timeout (30 s).
    expireInSeconds: 120,
    deadLetter: CLASSIFY_TICKET_FAILED_QUEUE,
  })

  await boss.work<ClassifyTicketJob>(CLASSIFY_TICKET_QUEUE, async ([job]) => {
    const { ticketId } = job!.data
    try {
      const category = await classifyTicket(db, classify, ticketId)
      if (category) console.log(`Ticket #${ticketId} classified: ${category}`)
    } catch (err) {
      console.error(`Ticket #${ticketId}: classification failed`, err)
      throw err
    }
  })

  return {
    queue: async (ticketId) => {
      const data: ClassifyTicketJob = { ticketId }
      await boss.send(CLASSIFY_TICKET_QUEUE, data)
    },
    stop: () => boss.stop(),
  }
}
