import { SenderType, TicketStatus } from '@helpdesk/shared'
import type { TicketResolver } from './ai.ts'
import type { Prisma } from './generated/prisma/client.ts'
import type { Db } from './prisma.ts'

/** pg-boss queue of new tickets the AI tries to answer from the knowledge base. */
export const AUTO_RESOLVE_TICKET_QUEUE = 'auto-resolve-ticket'

/**
 * Where an auto-resolve job goes once its retries are used up. Its worker
 * opens the ticket (`openTicket`) for an agent to answer.
 */
export const AUTO_RESOLVE_TICKET_FAILED_QUEUE = 'auto-resolve-ticket-failed'

/** The data of an `AUTO_RESOLVE_TICKET_QUEUE` job. */
export interface AutoResolveTicketJob {
  ticketId: number
}

/** Queues a new ticket for the AI to answer; resolves once it is queued. */
export type QueueTicketAutoResolve = (ticketId: number) => Promise<void>

/**
 * The AI's statuses: a ticket in one is waiting for the AI or being answered
 * by it, and is left out of the ticket list.
 */
export const AI_TICKET_STATUSES = [TicketStatus.New, TicketStatus.Processing]

/**
 * The longest a ticket may stay in an AI status, in ms; `openStaleTickets`
 * then opens it. A safety net: normally the job, or its dead letter worker,
 * moves the ticket on well before (4 tries of at most 2 minutes, with 30 s to
 * 2 min between them), but a ticket whose job is lost (the worker no longer
 * runs, say) still reaches the agents.
 */
export const AI_STATUS_MAX_AGE_MS = 15 * 60_000

/**
 * A ticket the AI hands to the agents without answering it: open, and no
 * longer assigned to the AI agent. Only applied to tickets in an AI status,
 * whose only possible assignee is the AI agent (people can't see or assign
 * them), so clearing the assignee only ever unassigns the AI.
 */
const openForAgents = {
  status: TicketStatus.Open,
  assignedToId: null,
} satisfies Prisma.TicketUncheckedUpdateManyInput

/** What `autoResolveTicket` did. */
export type AutoResolveOutcome =
  /** The AI answered: its reply is saved and the ticket is resolved. */
  | 'resolved'
  /** The AI couldn't answer: the ticket is open for an agent. */
  | 'escalated'
  /** No ticket waiting for the AI (gone, or an agent already changed it). */
  | 'skipped'

/**
 * Asks the AI to answer ticket `ticketId` from the knowledge base. The ticket
 * goes from `New` to `Processing` while the AI works, then to `Resolved` with
 * the AI's reply (`SenderType.Ai`) if it could answer (staying assigned to
 * the AI agent), or to `Open` and unassigned for an agent if not. Every step only applies while the ticket is still in an AI
 * status (and the reply only while it has none), so anything an agent did
 * meanwhile on the ticket's page wins. Rejects if the AI fails, so the job is
 * retried; the ticket stays `Processing` (and hidden) until then. A retry
 * picks up a `Processing` ticket again.
 */
export async function autoResolveTicket(
  db: Db,
  resolve: TicketResolver,
  ticketId: number,
): Promise<AutoResolveOutcome> {
  const { count: claimed } = await db.ticket.updateMany({
    where: { id: ticketId, status: { in: AI_TICKET_STATUSES } },
    data: { status: TicketStatus.Processing },
  })
  if (claimed === 0) return 'skipped'
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    select: { subject: true, body: true, senderName: true },
  })
  if (!ticket) return 'skipped'
  const reply = await resolve(ticket)

  return db.$transaction(async (tx) => {
    if (reply !== null) {
      const { count } = await tx.ticket.updateMany({
        where: {
          id: ticketId,
          status: TicketStatus.Processing,
          replies: { none: {} },
        },
        data: { status: TicketStatus.Resolved, resolvedAt: new Date() },
      })
      if (count > 0) {
        await tx.ticketReply.create({
          data: { ticketId, senderType: SenderType.Ai, body: reply },
        })
        return 'resolved'
      }
    }
    const { count } = await tx.ticket.updateMany({
      where: { id: ticketId, status: TicketStatus.Processing },
      data: openForAgents,
    })
    return count > 0 ? 'escalated' : 'skipped'
  })
}

/**
 * Hands ticket `ticketId` to the agents (`Open`) without an AI reply, if it is
 * still in an AI status: for when it can't be queued, or the AI keeps failing.
 */
export async function openTicket(db: Db, ticketId: number): Promise<void> {
  await db.ticket.updateMany({
    where: { id: ticketId, status: { in: AI_TICKET_STATUSES } },
    data: openForAgents,
  })
}

/**
 * Opens (for the agents, without an AI reply) every ticket that has been in
 * an AI status for longer than `AI_STATUS_MAX_AGE_MS`, counted from its
 * creation. Resolves to how many were opened. If the AI's job for one of them
 * still finishes later, it finds the ticket open and leaves it.
 */
export async function openStaleTickets(
  db: Db,
  now: Date = new Date(),
): Promise<number> {
  const { count } = await db.ticket.updateMany({
    where: {
      status: { in: AI_TICKET_STATUSES },
      createdAt: { lt: new Date(now.getTime() - AI_STATUS_MAX_AGE_MS) },
    },
    data: openForAgents,
  })
  return count
}
