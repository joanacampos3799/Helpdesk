import { Router } from 'express'
import type { RequestHandler } from 'express'
import { createUserSchema, Role, updateUserSchema } from '@helpdesk/shared'
import type {
  ApiError,
  CreateUserResponse,
  UpdateUserResponse,
  UsersResponse,
} from '@helpdesk/shared'
import type { Auth } from './auth.ts'
import type { Db } from './prisma.ts'
import { requireRole } from './require-auth.ts'
import { createAgent, deleteUser, listUsers, updateUser } from './users.ts'
import type { DeleteUserResult, UpdateUserResult } from './users.ts'
import { sendError, validate } from './validation.ts'

const EMAIL_TAKEN = 'A user with this email already exists.'
const USER_NOT_FOUND = 'User not found.'

// 400 rather than 403 for users that can't be changed, so the dialogs show
// the message.
const updateErrors: Record<
  Exclude<UpdateUserResult, { ok: true }>['reason'],
  [number, string]
> = {
  'not-found': [404, USER_NOT_FOUND],
  'email-taken': [409, EMAIL_TAKEN],
  'ai-agent': [400, 'The AI agent cannot be edited.'],
}

const deleteErrors: Record<
  Exclude<DeleteUserResult, { ok: true }>['reason'],
  [number, string]
> = {
  'not-found': [404, USER_NOT_FOUND],
  admin: [400, 'The admin cannot be deleted.'],
  'ai-agent': [400, 'The AI agent cannot be deleted.'],
}

/**
 * The admin's user-management endpoints, mounted at /api/users by
 * `createApp()`. Every route here is admin only: the checks run once, for the
 * whole router, before any handler.
 */
export function createUsersRouter(
  auth: Auth,
  db: Db,
  requireAuth: RequestHandler,
) {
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
    const details = validate(createUserSchema, req.body, res)
    if (!details) return

    const user = await createAgent(auth, details)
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
    const changes = validate(updateUserSchema, req.body, res)
    if (!changes) return

    const result = await updateUser(auth, req.params.id, changes, {
      keepSessionToken: res.locals.session.token,
    })
    if (!result.ok) {
      const [status, error] = updateErrors[result.reason]
      sendError(res, status, error)
      return
    }

    const body: UpdateUserResponse = { user: result.user }
    res.json(body)
  })

  // DELETE /api/users/:id: soft-delete a user and unassign their tickets that
  // aren't closed (see deleteUser()). The admin can't be deleted; that is a
  // 400 so the client shows the message.
  router.delete('/:id', async (req, res) => {
    const result = await deleteUser(auth, db, req.params.id)
    if (!result.ok) {
      const [status, error] = deleteErrors[result.reason]
      sendError(res, status, error)
      return
    }
    res.status(204).end()
  })

  return router
}
