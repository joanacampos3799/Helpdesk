import { Router } from 'express'
import type { RequestHandler } from 'express'
import {
  SUMMARY_MAX_LENGTH,
  ticketListQuerySchema,
  updateTicketSchema,
} from '@helpdesk/shared'
import type {
  TicketResponse,
  TicketsResponse,
  TicketSummaryResponse,
} from '@helpdesk/shared'
import type { TicketSummarizer } from './ai.ts'
import type { Db } from './prisma.ts'
import { parseIntId } from './route-params.ts'
import {
  getTicket,
  listTickets,
  TICKET_NOT_FOUND,
  updateTicket,
} from './tickets.ts'
import type { UpdateTicketResult } from './tickets.ts'
import { sendError, validate } from './validation.ts'

export const SUMMARY_UNAVAILABLE = 'Summaries are not available right now.'
export const SUMMARY_FAILED = 'Could not summarize the ticket. Try again.'

const updateErrors: Record<
  Exclude<UpdateTicketResult, { ok: true }>['reason'],
  [number, string]
> = {
  'not-found': [404, TICKET_NOT_FOUND],
  forbidden: [403, 'You can only assign unassigned tickets to yourself.'],
  'invalid-assignee': [400, 'That user cannot be assigned tickets.'],
  conflict: [
    409,
    'Someone else changed the assignment. Reload the ticket and try again.',
  ],
}

/**
 * Ticket endpoints, mounted at /api/tickets by `createApp()`. Every signed-in
 * user (agent or admin) may use them; who may assign whom is checked in
 * `updateTicket()`. Replies have their own router (`replies-router.ts`).
 * `summarizeTicket` is undefined when no AI key is configured.
 */
export function createTicketsRouter(
  db: Db,
  requireAuth: RequestHandler,
  summarizeTicket?: TicketSummarizer,
) {
  const router = Router()
  router.use(requireAuth)

  // GET /api/tickets: one page of tickets, filtered and sorted.
  router.get('/', async (req, res) => {
    const query = validate(ticketListQuerySchema, req.query, res)
    if (!query) return
    const body: TicketsResponse = await listTickets(db, query, res.locals.user)
    res.json(body)
  })

  // GET /api/tickets/:id: one ticket with its body and replies.
  router.get('/:id', async (req, res) => {
    const id = parseIntId(req.params.id)
    const ticket = id === null ? null : await getTicket(db, id)
    if (!ticket) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }
    const body: TicketResponse = { ticket }
    res.json(body)
  })

  // PATCH /api/tickets/:id: change status, category or assignee.
  router.patch('/:id', async (req, res) => {
    const id = parseIntId(req.params.id)
    if (id === null) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }
    const changes = validate(updateTicketSchema, req.body, res)
    if (!changes) return

    const result = await updateTicket(db, id, changes, res.locals.user)
    if (!result.ok) {
      const [status, error] = updateErrors[result.reason]
      sendError(res, status, error)
      return
    }
    const body: TicketResponse = { ticket: result.ticket }
    res.json(body)
  })

  // POST /api/tickets/:id/summary: an AI summary of the ticket and its
  // replies, made anew on every request (POST, so nothing caches it). Saves
  // nothing.
  router.post('/:id/summary', async (req, res) => {
    const id = parseIntId(req.params.id)
    if (id === null) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }
    if (!summarizeTicket) {
      sendError(res, 503, SUMMARY_UNAVAILABLE)
      return
    }
    const ticket = await getTicket(db, id)
    if (!ticket) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }

    let summary: string
    try {
      summary = (await summarizeTicket(ticket)).trim()
    } catch (err) {
      console.error('Summarizing a ticket failed', err)
      sendError(res, 502, SUMMARY_FAILED)
      return
    }
    // An empty answer says nothing; an overlong one is not a summary.
    if (!summary || summary.length > SUMMARY_MAX_LENGTH) {
      sendError(res, 502, SUMMARY_FAILED)
      return
    }
    const body: TicketSummaryResponse = { summary }
    res.json(body)
  })

  return router
}
