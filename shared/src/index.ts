// Types and validation schemas shared by the client and the server.

import * as z from 'zod'

export interface HealthResponse {
  status: 'ok' | 'error'
  database: 'ok' | 'unreachable'
  timestamp: string
}

/**
 * User roles. Same values as the `Role` enum in the Prisma schema.
 * A const object rather than a TypeScript `enum`, so it is plain JavaScript
 * and the values stay ordinary strings in JSON.
 */
export const Role = {
  Admin: 'admin',
  Agent: 'agent',
} as const

export type Role = (typeof Role)[keyof typeof Role]

/** GET /api/me: the logged-in user. */
export interface MeResponse {
  user: {
    id: string
    name: string
    email: string
    role: Role
  }
}

/** One user in the admin's user list. */
export interface UserListItem {
  id: string
  name: string
  email: string
  role: Role
  /** ISO 8601 timestamp. */
  createdAt: string
}

/** GET /api/users (admin only): every user, sorted by name. */
export interface UsersResponse {
  users: UserListItem[]
}

/**
 * Most characters a password may have: Better Auth's default
 * `maxPasswordLength`, which its own sign-in and password routes enforce.
 */
export const PASSWORD_MAX_LENGTH = 128

/**
 * POST /api/users (admin only) body: a new agent. The client form and the
 * server both validate with this schema, so the rules can't drift apart.
 */
export const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Name must be at least 3 characters.')
    .max(100, 'Name must be at most 100 characters.'),
  // 254: the longest address that SMTP can deliver.
  email: z
    .email('Enter a valid email address.')
    .max(254, 'Email must be at most 254 characters.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(
      PASSWORD_MAX_LENGTH,
      `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`,
    ),
})

export type CreateUserRequest = z.infer<typeof createUserSchema>

/** POST /api/users (admin only): the user just created. */
export interface CreateUserResponse {
  user: UserListItem
}

export interface ApiError {
  error: string
}
