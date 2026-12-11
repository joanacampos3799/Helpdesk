import type { RequestHandler } from 'express'
import { fromNodeHeaders } from 'better-auth/node'
import type { ApiError } from '@helpdesk/shared'
import type { Auth } from './auth.ts'

type Session = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>

declare global {
  namespace Express {
    // Set by requireAuth. Only read these in handlers that run after it.
    interface Locals {
      user: Session['user']
      session: Session['session']
    }
  }
}

/**
 * Middleware that lets a request through only with a valid session, and puts
 * the user and session on `res.locals`. Otherwise it answers 401.
 * The session is checked against the database on every request (no cookie
 * cache), so a revoked session is refused immediately.
 */
export function createRequireAuth(auth: Auth): RequestHandler {
  return async (req, res, next) => {
    const result = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    })
    if (!result) {
      const body: ApiError = { error: 'Not authenticated' }
      res.status(401).json(body)
      return
    }
    res.locals.user = result.user
    res.locals.session = result.session
    next()
  }
}
