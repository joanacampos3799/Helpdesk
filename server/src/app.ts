import express from 'express'
import type { ErrorRequestHandler } from 'express'
import { toNodeHandler } from 'better-auth/node'
import helmet from 'helmet'
import { Role } from '@helpdesk/shared'
import type { ApiError, HealthResponse, MeResponse } from '@helpdesk/shared'
import type { ReplyPolisher, TicketSummarizer } from './ai.ts'
import type { QueueTicketAutoResolve } from './auto-resolve.ts'
import type { QueueTicketClassification } from './classification.ts'
import { CLIENT_IP_HEADER } from './auth.ts'
import type { Auth } from './auth.ts'
import type { Db } from './prisma.ts'
import { createDashboardRouter } from './dashboard-router.ts'
import { createInboundEmailRouter } from './inbound-email-router.ts'
import { createRepliesRouter } from './replies-router.ts'
import { createRequireAuth } from './require-auth.ts'
import { createRequireWebhookSecret } from './require-webhook-secret.ts'
import { createTicketsRouter } from './tickets-router.ts'
import { createUsersRouter } from './users-router.ts'

export interface AppDependencies {
  /** Resolves if the database answers, rejects otherwise. */
  checkDatabase: () => Promise<void>
  auth: Auth
  /** The application database (tickets). */
  db: Db
  /**
   * Express `trust proxy` setting: how to find the client IP behind reverse
   * proxies (number of hops, or proxy addresses/subnets). Default `false`:
   * the app faces clients directly and X-Forwarded-For is ignored.
   */
  trustProxy?: boolean | number | string
  /**
   * Shared secret the email provider sends in the X-Webhook-Secret header
   * (WEBHOOK_SECRET). Unset: the inbound email webhook answers 503.
   */
  webhookSecret?: string
  /**
   * Improves an agent's draft reply with AI (POST
   * /api/tickets/:id/replies/polish). Unset (no OPENAI_API_KEY): that
   * endpoint answers 503.
   */
  polishReply?: ReplyPolisher
  /**
   * Summarises a ticket and its replies with AI (POST
   * /api/tickets/:id/summary). Unset (no OPENAI_API_KEY): that endpoint
   * answers 503.
   */
  summarizeTicket?: TicketSummarizer
  /**
   * Queues a new ticket from the inbound email webhook for AI classification
   * in the background. Unset (no OPENAI_API_KEY): new tickets keep the
   * default category.
   */
  queueClassification?: QueueTicketClassification
  /**
   * Queues a new ticket from the inbound email webhook for the AI to answer
   * from the knowledge base; the ticket is left out of the ticket list until
   * then. Unset (no OPENAI_API_KEY or no knowledge base): new tickets go
   * straight to the agents.
   */
  queueAutoResolve?: QueueTicketAutoResolve
}

export function createApp({
  checkDatabase,
  auth,
  db,
  trustProxy = false,
  webhookSecret,
  polishReply,
  summarizeTicket,
  queueClassification,
  queueAutoResolve,
}: AppDependencies) {
  const app = express()
  app.set('trust proxy', trustProxy)

  // Security headers (CSP, nosniff, frame options, HSTS...); also removes X-Powered-By.
  app.use(helmet())

  // Better Auth rate-limits by client IP, read from CLIENT_IP_HEADER. Set it
  // from req.ip (which honours `trust proxy`) and overwrite any client value.
  app.use('/api/auth', (req, _res, next) => {
    if (req.ip) req.headers[CLIENT_IP_HEADER] = req.ip
    else delete req.headers[CLIENT_IP_HEADER]
    next()
  })

  // Better Auth reads the raw body itself, so it must come before express.json().
  app.all('/api/auth/*splat', toNodeHandler(auth))

  // Webhook for incoming email (POST /api/inbound-email), protected by a
  // shared secret instead of a session. Before express.json(): it checks the
  // secret before reading the body, and parses with a larger size limit.
  app.use(
    '/api/inbound-email',
    createInboundEmailRouter(db, createRequireWebhookSecret(webhookSecret), {
      queueClassification,
      queueAutoResolve,
    }),
  )

  app.use(express.json())

  app.get('/api/health', async (_req, res) => {
    let database: HealthResponse['database'] = 'ok'
    try {
      await checkDatabase()
    } catch (err) {
      console.error('Health check: database unreachable', err)
      database = 'unreachable'
    }

    const body: HealthResponse = {
      status: database === 'ok' ? 'ok' : 'error',
      database,
      timestamp: new Date().toISOString(),
    }
    res.status(database === 'ok' ? 200 : 503).json(body)
  })

  const requireAuth = createRequireAuth(auth)

  app.get('/api/me', requireAuth, (_req, res) => {
    const { id, name, email, role } = res.locals.user
    // Anything other than admin is treated as the least-privileged role.
    const body: MeResponse = {
      user: {
        id,
        name,
        email,
        role: role === Role.Admin ? Role.Admin : Role.Agent,
      },
    }
    res.json(body)
  })

  // Admin-only user management (GET, POST /api/users; PATCH, DELETE
  // /api/users/:id).
  app.use('/api/users', createUsersRouter(auth, db, requireAuth))

  // Tickets and their replies, for every signed-in user. Replies first: the
  // tickets router checks the session on every /api/tickets path, so a reply
  // request would otherwise be checked twice.
  // POST /api/tickets/:id/replies, POST /api/tickets/:id/replies/polish
  app.use(
    '/api/tickets/:id/replies',
    createRepliesRouter(db, requireAuth, polishReply),
  )
  // GET /api/tickets; GET, PATCH /api/tickets/:id;
  // POST /api/tickets/:id/summary
  app.use('/api/tickets', createTicketsRouter(db, requireAuth, summarizeTicket))

  // GET /api/dashboard: ticket figures, for every signed-in user.
  app.use('/api/dashboard', createDashboardRouter(db, requireAuth))

  // Unknown API routes return JSON instead of Express's default HTML page.
  app.use('/api', (_req, res) => {
    const body: ApiError = { error: 'Not found' }
    res.status(404).json(body)
  })

  // Express 5 forwards errors thrown in async handlers here automatically.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    // The JSON body parser's errors: body too large (413) or not valid JSON
    // (400). Answered as JSON with a fixed message, without the details.
    if (err?.type === 'entity.too.large') {
      const body: ApiError = { error: 'Request body too large.' }
      res.status(413).json(body)
      return
    }
    if (err?.type === 'entity.parse.failed') {
      const body: ApiError = { error: 'Invalid JSON.' }
      res.status(400).json(body)
      return
    }
    console.error(err)
    const body: ApiError = { error: 'Internal server error' }
    res.status(500).json(body)
  }
  app.use(errorHandler)

  return app
}
