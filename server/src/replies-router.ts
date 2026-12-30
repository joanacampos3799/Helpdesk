import { Router } from 'express'
import type { RequestHandler } from 'express'
import { createReplySchema } from '@helpdesk/shared'
import type { CreateReplyResponse } from '@helpdesk/shared'
import type { Db } from './prisma.ts'
import { parseIntId } from './route-params.ts'
import { createReply, TICKET_NOT_FOUND } from './tickets.ts'
import { sendError, validate } from './validation.ts'

/**
 * A ticket's replies, mounted at /api/tickets/:id/replies by `createApp()`
 * (`mergeParams` makes the ticket's `:id` available here). Every signed-in
 * user (agent or admin) may reply to any ticket.
 */
export function createRepliesRouter(db: Db, requireAuth: RequestHandler) {
  const router = Router({ mergeParams: true })
  router.use(requireAuth)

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
