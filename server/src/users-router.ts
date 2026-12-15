import { Router } from 'express'
import type { RequestHandler } from 'express'
import { createUserSchema, Role } from '@helpdesk/shared'
import type {
  ApiError,
  CreateUserResponse,
  UsersResponse,
} from '@helpdesk/shared'
import type { Auth } from './auth.ts'
import { requireRole } from './require-auth.ts'
import { createAgent, listUsers } from './users.ts'

/**
 * The admin's user-management endpoints, mounted at /api/users by
 * `createApp()`. Every route here is admin only: the checks run once, for the
 * whole router, before any handler.
 */
export function createUsersRouter(auth: Auth, requireAuth: RequestHandler) {
  const router = Router()
  router.use(requireAuth, requireRole(Role.Admin))

  // GET /api/users: every user, for the Users page.
  router.get('/', async (_req, res) => {
    const body: UsersResponse = { users: await listUsers(auth) }
    res.json(body)
  })

  // POST /api/users: create an agent (name, email, password). The role is
  // never taken from the body.
  router.post('/', async (req, res) => {
    const parsed = createUserSchema.safeParse(req.body)
    if (!parsed.success) {
      const body: ApiError = {
        error: parsed.error.issues[0]?.message ?? 'Invalid user details.',
      }
      res.status(400).json(body)
      return
    }

    const user = await createAgent(auth, parsed.data)
    if (!user) {
      const body: ApiError = { error: 'A user with this email already exists.' }
      res.status(409).json(body)
      return
    }

    const body: CreateUserResponse = { user }
    res.status(201).json(body)
  })

  return router
}
