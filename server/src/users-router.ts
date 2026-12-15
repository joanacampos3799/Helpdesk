import { Router } from 'express'
import type { RequestHandler, Response } from 'express'
import type * as z from 'zod'
import { createUserSchema, Role, updateUserSchema } from '@helpdesk/shared'
import type {
  ApiError,
  CreateUserResponse,
  UpdateUserResponse,
  UsersResponse,
} from '@helpdesk/shared'
import type { Auth } from './auth.ts'
import { requireRole } from './require-auth.ts'
import { createAgent, deleteUser, listUsers, updateUser } from './users.ts'

const EMAIL_TAKEN = 'A user with this email already exists.'

/** 400 with the first validation message, for a body the schema rejected. */
function sendInvalidBody(res: Response, error: z.ZodError) {
  const body: ApiError = {
    error: error.issues[0]?.message ?? 'Invalid user details.',
  }
  res.status(400).json(body)
}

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
      sendInvalidBody(res, parsed.error)
      return
    }

    const user = await createAgent(auth, parsed.data)
    if (!user) {
      const body: ApiError = { error: EMAIL_TAKEN }
      res.status(409).json(body)
      return
    }

    const body: CreateUserResponse = { user }
    res.status(201).json(body)
  })

  // PATCH /api/users/:id: change name and email, and the password if one is
  // given (which signs the user out everywhere but this request's session).
  // The role is never taken from the body.
  router.patch('/:id', async (req, res) => {
    const parsed = updateUserSchema.safeParse(req.body)
    if (!parsed.success) {
      sendInvalidBody(res, parsed.error)
      return
    }

    const result = await updateUser(auth, req.params.id, parsed.data, {
      keepSessionToken: res.locals.session.token,
    })
    if (!result.ok) {
      const notFound = result.reason === 'not-found'
      const body: ApiError = {
        error: notFound ? 'User not found.' : EMAIL_TAKEN,
      }
      res.status(notFound ? 404 : 409).json(body)
      return
    }

    const body: UpdateUserResponse = { user: result.user }
    res.json(body)
  })

  // DELETE /api/users/:id: soft-delete a user (see deleteUser()). The admin
  // can't be deleted; that is a 400 so the client shows the message.
  router.delete('/:id', async (req, res) => {
    const result = await deleteUser(auth, req.params.id)
    if (!result.ok) {
      const notFound = result.reason === 'not-found'
      const body: ApiError = {
        error: notFound ? 'User not found.' : 'The admin cannot be deleted.',
      }
      res.status(notFound ? 404 : 400).json(body)
      return
    }
    res.status(204).end()
  })

  return router
}
