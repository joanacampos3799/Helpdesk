import express from 'express'
import type { RequestHandler } from 'express'
import { inboundEmailSchema } from '@helpdesk/shared'
import type { InboundEmailResponse } from '@helpdesk/shared'
import type { Db } from './prisma.ts'
import { createTicketFromEmail } from './tickets.ts'
import { validate } from './validation.ts'

/**
 * Largest webhook body accepted. Emails (with an HTML version) can be larger
 * than Express's 100kb default; bigger requests get a 413.
 */
export const INBOUND_EMAIL_BODY_LIMIT = '1mb'

/**
 * Webhook the email provider calls for each email the support mailbox
 * receives; mounted at /api/inbound-email by `createApp()`, before the app's
 * own `express.json()`. Not for signed-in users: `requireWebhookSecret`
 * checks the shared secret first, and only then is the body read.
 */
export function createInboundEmailRouter(
  db: Db,
  requireWebhookSecret: RequestHandler,
) {
  const router = express.Router()

  // POST /api/inbound-email: an `InboundEmail` becomes a new ticket.
  router.post(
    '/',
    requireWebhookSecret,
    express.json({ limit: INBOUND_EMAIL_BODY_LIMIT }),
    async (req, res) => {
      const email = validate(inboundEmailSchema, req.body, res)
      if (!email) return
      const id = await createTicketFromEmail(db, email)
      const body: InboundEmailResponse = { ticket: { id } }
      res.status(201).json(body)
    },
  )

  return router
}
