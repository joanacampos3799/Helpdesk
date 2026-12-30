import { Router } from 'express'
import type { RequestHandler } from 'express'
import { createReplySchema } from '@helpdesk/shared'
import type { CreateReplyResponse, PolishReplyResponse } from '@helpdesk/shared'
import type { ReplyPolisher } from './ai.ts'
import type { Db } from './prisma.ts'
import { parseIntId } from './route-params.ts'
import { createReply, getTicket, TICKET_NOT_FOUND } from './tickets.ts'
import { sendError, validate } from './validation.ts'

export const POLISH_UNAVAILABLE = 'Polishing is not available right now.'
export const POLISH_FAILED = 'Could not polish the reply. Try again.'

/**
 * A ticket's replies, mounted at /api/tickets/:id/replies by `createApp()`
 * (`mergeParams` makes the ticket's `:id` available here). Every signed-in
 * user (agent or admin) may reply to any ticket. `polishReply` is undefined
 * when no AI key is configured.
 */
export function createRepliesRouter(
  db: Db,
  requireAuth: RequestHandler,
  polishReply?: ReplyPolisher,
) {
  const router = Router({ mergeParams: true })
  router.use(requireAuth)

  // POST /api/tickets/:id/replies/polish: an AI-improved version of the
  // agent's draft, for the agent to review. Saves nothing.
  router.post<'/polish', { id: string }>('/polish', async (req, res) => {
    const ticketId = parseIntId(req.params.id)
    if (ticketId === null) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }
    const data = validate(createReplySchema, req.body, res)
    if (!data) return
    if (!polishReply) {
      sendError(res, 503, POLISH_UNAVAILABLE)
      return
    }

    const ticket = await getTicket(db, ticketId)
    if (!ticket) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }

    let polished: string
    try {
      polished = await polishReply(data.body, {
        subject: ticket.subject,
        senderName: ticket.senderName,
        message: ticket.body,
        agentName: res.locals.user.name,
      })
    } catch (err) {
      console.error('Polishing a reply failed', err)
      sendError(res, 502, POLISH_FAILED)
      return
    }
    // An empty answer would leave the agent with nothing; one that is too
    // long could not be sent as a reply.
    const checked = createReplySchema.safeParse({ body: polished })
    if (!checked.success) {
      sendError(res, 502, POLISH_FAILED)
      return
    }
    const body: PolishReplyResponse = { body: checked.data.body }
    res.json(body)
  })

  // POST /api/tickets/:id/replies: add an agent reply to the ticket's thread.
  router.post<'/', { id: string }>('/', async (req, res) => {
    const ticketId = parseIntId(req.params.id)
    if (ticketId === null) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }
    const data = validate(createReplySchema, req.body, res)
    if (!data) return

    const reply = await createReply(db, ticketId, data)
    if (!reply) {
      sendError(res, 404, TICKET_NOT_FOUND)
      return
    }
    const body: CreateReplyResponse = { reply }
    res.status(201).json(body)
  })

  return router
}
