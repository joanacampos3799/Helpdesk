import { Role } from '@helpdesk/shared'
import type { CreateUserRequest, UserListItem } from '@helpdesk/shared'
import type { Auth } from './auth.ts'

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
  return users.map(toUserListItem)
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
