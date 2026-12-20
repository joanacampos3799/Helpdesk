import { Router } from 'express'
import type { RequestHandler, Response } from 'express'
import { ticketListQuerySchema, updateTicketSchema } from '@helpdesk/shared'
import type {
  ApiError,
  TicketResponse,
  TicketsResponse,
} from '@helpdesk/shared'
import type { Db } from './prisma.ts'
import { getTicket, listTickets, updateTicket } from './tickets.ts'
import type { UpdateTicketResult } from './tickets.ts'
import { validate } from './validation.ts'

const NOT_FOUND = 'Ticket not found.'

/** Largest id PostgreSQL's `integer` holds. */
const MAX_ID = 2_147_483_647

/** The ticket id in the URL, or null if it can't be one (answered as 404). */
function parseTicketId(value: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null
  const id = Number(value)
  return id <= MAX_ID ? id : null
}

function sendError(res: Response, status: number, error: string) {
  const body: ApiError = { error }
  res.status(status).json(body)
}

const updateErrors: Record<
  Exclude<UpdateTicketResult, { ok: true }>['reason'],
  [number, string]
> = {
  'not-found': [404, NOT_FOUND],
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
 * `updateTicket()`.
 */
export function createTicketsRouter(db: Db, requireAuth: RequestHandler) {
  const router = Router()
  router.use(requireAuth)

  // GET /api/tickets: one page of tickets, filtered and sorted.
  router.get('/', async (req, res) => {
    const query = validate(ticketListQuerySchema, req.query, res)
    if (!query) return
    const body: TicketsResponse = await listTickets(db, query, res.locals.user)
    res.json(body)
  })

  // GET /api/tickets/:id: one ticket with its body.
  router.get('/:id', async (req, res) => {
    const id = parseTicketId(req.params.id)
    const ticket = id === null ? null : await getTicket(db, id)
    if (!ticket) {
      sendError(res, 404, NOT_FOUND)
      return
    }
    const body: TicketResponse = { ticket }
    res.json(body)
  })

  // PATCH /api/tickets/:id: change status, category or assignee.
  router.patch('/:id', async (req, res) => {
    const id = parseTicketId(req.params.id)
    if (id === null) {
      sendError(res, 404, NOT_FOUND)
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

  return router
}
