import express from 'express'
import type { ErrorRequestHandler } from 'express'
import { toNodeHandler } from 'better-auth/node'
import helmet from 'helmet'
import { Role } from '@helpdesk/shared'
import type {
  ApiError,
  HealthResponse,
  MeResponse,
  UsersResponse,
} from '@helpdesk/shared'
import { CLIENT_IP_HEADER } from './auth.ts'
import type { Auth } from './auth.ts'
import { createRequireAuth, requireRole } from './require-auth.ts'
import { listUsers } from './users.ts'

export interface AppDependencies {
  /** Resolves if the database answers, rejects otherwise. */
  checkDatabase: () => Promise<void>
  auth: Auth
  /**
   * Express `trust proxy` setting: how to find the client IP behind reverse
   * proxies (number of hops, or proxy addresses/subnets). Default `false`:
   * the app faces clients directly and X-Forwarded-For is ignored.
   */
  trustProxy?: boolean | number | string
}

export function createApp({
  checkDatabase,
  auth,
  trustProxy = false,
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

  // Admin only: every user, for the Users page.
  app.get(
    '/api/users',
    requireAuth,
    requireRole(Role.Admin),
    async (_req, res) => {
      const body: UsersResponse = { users: await listUsers(auth) }
      res.json(body)
    },
  )

  // Unknown API routes return JSON instead of Express's default HTML page.
  app.use('/api', (_req, res) => {
    const body: ApiError = { error: 'Not found' }
    res.status(404).json(body)
  })

  // Express 5 forwards errors thrown in async handlers here automatically.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err)
    const body: ApiError = { error: 'Internal server error' }
    res.status(500).json(body)
  }
  app.use(errorHandler)

  return app
}
