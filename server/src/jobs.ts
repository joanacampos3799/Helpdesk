import { PgBoss } from 'pg-boss'
import type { TicketClassifier, TicketResolver } from './ai.ts'
import {
  AUTO_RESOLVE_TICKET_FAILED_QUEUE,
  AUTO_RESOLVE_TICKET_QUEUE,
  autoResolveTicket,
  openTicket,
} from './auto-resolve.ts'
import type {
  AutoResolveTicketJob,
  QueueTicketAutoResolve,
} from './auto-resolve.ts'
import {
  CLASSIFY_TICKET_FAILED_QUEUE,
  CLASSIFY_TICKET_QUEUE,
  classifyTicket,
} from './classification.ts'
import type {
  ClassifyTicketJob,
  QueueTicketClassification,
} from './classification.ts'
import type { Db } from './prisma.ts'

/**
 * Retries of a failed AI job: 3, with exponential backoff (30 s, 1 min,
 * 2 min, roughly), then the job moves to its queue's dead letter queue.
 */
const RETRY_OPTIONS = {
  retryLimit: 3,
  retryDelay: 30,
  retryBackoff: true,
  // Longer than the AI call's own timeout (30 s).
  expireInSeconds: 120,
}

export interface BackgroundJobs {
  /** Queues a new ticket for classification (only with a classifier). */
  queueClassification?: QueueTicketClassification
  /** Queues a new ticket for the AI to answer (only with a resolver). */
  queueAutoResolve?: QueueTicketAutoResolve
  /** Stops the workers (waiting for running jobs) and closes the connection. */
  stop: () => Promise<void>
}

/**
 * Starts pg-boss on `connectionString` (it keeps its job tables in its own
 * `pgboss` schema, outside Prisma's), creates the queues and runs the
 * workers in this process: classification with `classify`, auto-resolve
 * with `resolve` (each only if given).
 */
export async function startBackgroundJobs({
  connectionString,
  db,
  classify,
  resolve,
}: {
  connectionString: string
  db: Db
  classify?: TicketClassifier
  resolve?: TicketResolver
}): Promise<BackgroundJobs> {
  const boss = new PgBoss(connectionString)
  boss.on('error', (err) => console.error('pg-boss error', err))
  await boss.start()
  const jobs: BackgroundJobs = { stop: () => boss.stop() }

  if (classify) {
    await boss.createQueue(CLASSIFY_TICKET_FAILED_QUEUE)
    await boss.createQueue(CLASSIFY_TICKET_QUEUE, {
      ...RETRY_OPTIONS,
      // The ticket then stays uncategorized for an agent.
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
    jobs.queueClassification = async (ticketId) => {
      const data: ClassifyTicketJob = { ticketId }
      await boss.send(CLASSIFY_TICKET_QUEUE, data)
    }
  }

  if (resolve) {
    await boss.createQueue(AUTO_RESOLVE_TICKET_FAILED_QUEUE)
    await boss.createQueue(AUTO_RESOLVE_TICKET_QUEUE, {
      ...RETRY_OPTIONS,
      deadLetter: AUTO_RESOLVE_TICKET_FAILED_QUEUE,
    })
    await boss.work<AutoResolveTicketJob>(
      AUTO_RESOLVE_TICKET_QUEUE,
      async ([job]) => {
        const { ticketId } = job!.data
        try {
          const outcome = await autoResolveTicket(db, resolve, ticketId)
          if (outcome !== 'skipped') {
            console.log(`Ticket #${ticketId} auto-resolve: ${outcome}`)
          }
        } catch (err) {
          console.error(`Ticket #${ticketId}: auto-resolve failed`, err)
          throw err
        }
      },
    )
    // Out of retries: the ticket goes to the agents without an AI reply.
    await boss.work<AutoResolveTicketJob>(
      AUTO_RESOLVE_TICKET_FAILED_QUEUE,
      async ([job]) => {
        const { ticketId } = job!.data
        await openTicket(db, ticketId)
        console.log(
          `Ticket #${ticketId}: auto-resolve gave up, opened for agents`,
        )
      },
    )
    jobs.queueAutoResolve = async (ticketId) => {
      const data: AutoResolveTicketJob = { ticketId }
      await boss.send(AUTO_RESOLVE_TICKET_QUEUE, data)
    }
  }

  return jobs
}
