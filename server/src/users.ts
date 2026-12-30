import { AI_AGENT_ID, Role, TicketStatus } from '@helpdesk/shared'
import type {
  CreateUserRequest,
  UpdateUserRequest,
  UserListItem,
} from '@helpdesk/shared'
import type { Auth } from './auth.ts'
import type { Db } from './prisma.ts'

export interface NewCredentialUser {
  email: string
  password: string
  name: string
  role: Role
}

/**
 * Creates a user who signs in with email and password. Public sign-up is
 * disabled, so this goes through Better Auth's internal adapter, the same way
 * its sign-up route does. Used by the seed scripts.
 */
export async function createCredentialUser(
  auth: Auth,
  { email, password, name, role }: NewCredentialUser,
) {
  const ctx = await auth.$context
  const hash = await ctx.password.hash(password)
  const user = await ctx.internalAdapter.createUser(
    { email, name, emailVerified: true, role },
    { method: 'email-password' },
  )
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: hash,
  })
  return user
}

/**
 * Most users the list returns. Better Auth's adapter silently caps queries at
 * 100 rows unless given a limit; a helpdesk has far fewer staff than this.
 * Add pagination before it gets near this number.
 */
export const USER_LIST_LIMIT = 1000

/**
 * Every user, sorted by name, for the admin's user list. Goes through Better
 * Auth's internal adapter so it works with the Prisma and in-memory adapters.
 * Only the fields the list shows are returned (never password hashes).
 */
export async function listUsers(auth: Auth): Promise<UserListItem[]> {
  const ctx = await auth.$context
  const users = await ctx.internalAdapter.listUsers(USER_LIST_LIMIT, 0, {
    field: 'name',
    direction: 'asc',
  })
  // Deleted users are left out here rather than in the query: the in-memory
  // test adapter can't reliably match a missing (null) field.
  return users.filter((user) => !isDeleted(user)).map(toUserListItem)
}

/**
 * Creates an agent for the admin's "Create user" form. Returns `null` if a
 * user with this email already exists (Better Auth compares emails in lower
 * case). The role is always agent: the seed script creates the admin.
 */
export async function createAgent(
  auth: Auth,
  { name, email, password }: CreateUserRequest,
): Promise<UserListItem | null> {
  const ctx = await auth.$context
  if (await ctx.internalAdapter.findUserByEmail(email)) return null
  const user = await createCredentialUser(auth, {
    name,
    email,
    password,
    role: Role.Agent,
  })
  return toUserListItem(user)
}

export type UpdateUserResult =
  | { ok: true; user: UserListItem }
  | { ok: false; reason: 'not-found' | 'email-taken' | 'ai-agent' }

/**
 * Changes a user's name and email for the admin's "Edit user" form, and their
 * password if one is given. A new password ends all of the user's sessions,
 * except `keepSessionToken` (the admin's own, when they edit themselves), so
 * whoever knew the old password is signed out. The role never changes here.
 */
export async function updateUser(
  auth: Auth,
  id: string,
  { name, email, password }: UpdateUserRequest,
  { keepSessionToken }: { keepSessionToken?: string } = {},
): Promise<UpdateUserResult> {
  const ctx = await auth.$context
  const existing = await ctx.internalAdapter.findUserById(id)
  if (!existing || isDeleted(existing))
    return { ok: false, reason: 'not-found' }
  // Its id is what marks it; a password would let someone sign in as it.
  if (id === AI_AGENT_ID) return { ok: false, reason: 'ai-agent' }

  const other = await ctx.internalAdapter.findUserByEmail(email)
  if (other && other.user.id !== id) return { ok: false, reason: 'email-taken' }

  const user = await ctx.internalAdapter.updateUser(id, { name, email })

  if (password) {
    const hash = await ctx.password.hash(password)
    const accounts = await ctx.internalAdapter.findAccounts(id)
    // updatePassword() only writes the credential account whose accountId is
    // the user's id (as createCredentialUser links it); match exactly that, so
    // a password change can never report success without happening.
    const hasCredential = accounts.some(
      (account) =>
        account.providerId === 'credential' && account.accountId === id,
    )
    if (hasCredential) {
      await ctx.internalAdapter.updatePassword(id, hash)
    } else {
      // No credential account (creation failed halfway): add one.
      await ctx.internalAdapter.linkAccount({
        userId: id,
        providerId: 'credential',
        accountId: id,
        password: hash,
      })
    }

    const sessions = await ctx.internalAdapter.listSessions(id)
    const tokens = sessions
      .map((session) => session.token)
      .filter((token) => token !== keepSessionToken)
    if (tokens.length > 0) await ctx.internalAdapter.deleteSessions(tokens)
  }

  return { ok: true, user: toUserListItem(user ?? existing) }
}

export type DeleteUserResult =
  { ok: true } | { ok: false; reason: 'not-found' | 'admin' | 'ai-agent' }

/**
 * Soft-deletes a user for the admin's "Delete user" button. The row stays
 * (records such as tickets will keep pointing to it), but:
 * - `deletedAt` is set, so the user leaves the list and can't get a session
 *   (see the session hook in auth.ts);
 * - the email is replaced by a placeholder built from the id (stored in
 *   lower case, like every email; still unique in practice) that can't receive mail,
 *   so the address can be given to a new user; the original is kept in
 *   `deletedEmail`;
 * - all of the user's sessions end at once;
 * - every ticket assigned to them that isn't closed is unassigned, so it goes
 *   back to the unassigned queue (closed tickets keep their assignee, as a
 *   record of who handled them).
 * The admin can't be deleted. Never delete user rows directly.
 */
export async function deleteUser(
  auth: Auth,
  db: Db,
  id: string,
): Promise<DeleteUserResult> {
  const ctx = await auth.$context
  const user = await ctx.internalAdapter.findUserById(id)
  if (!user) return { ok: false, reason: 'not-found' }
  if (isDeleted(user)) {
    // Already deleted, but an earlier delete may have failed after marking
    // the user and before ending their sessions or unassigning their tickets:
    // do both again so a retry repairs it.
    await ctx.internalAdapter.deleteUserSessions(id)
    await unassignOpenTickets(db, id)
    return { ok: false, reason: 'not-found' }
  }
  if ((user as { role?: string }).role === Role.Admin) {
    return { ok: false, reason: 'admin' }
  }
  if (id === AI_AGENT_ID) return { ok: false, reason: 'ai-agent' }

  await ctx.internalAdapter.updateUser(id, {
    deletedAt: new Date(),
    deletedEmail: user.email,
    email: `deleted+${id}@deleted.invalid`,
  })
  await ctx.internalAdapter.deleteUserSessions(id)
  // After marking the user deleted: from then on updateTicket() refuses to
  // assign them, so no new assignment can slip in behind this.
  await unassignOpenTickets(db, id)
  return { ok: true }
}

/** Unassigns every ticket of this user that isn't closed. */
async function unassignOpenTickets(db: Db, userId: string) {
  await db.ticket.updateMany({
    where: { assignedToId: userId, status: { not: TicketStatus.Closed } },
    data: { assignedToId: null },
  })
}

function isDeleted(user: object) {
  return Boolean((user as { deletedAt?: Date | null }).deletedAt)
}

/** Only the fields the user list shows (never password hashes). */
function toUserListItem(user: {
  id: string
  name: string
  email: string
  createdAt: Date | string
}): UserListItem {
  const { role } = user as typeof user & { role?: string }
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    // Anything other than admin is treated as the least-privileged role.
    role: role === Role.Admin ? Role.Admin : Role.Agent,
    createdAt: new Date(user.createdAt).toISOString(),
  }
}
