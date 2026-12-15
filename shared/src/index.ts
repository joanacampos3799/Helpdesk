// Types shared by the client and the server.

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

export interface ApiError {
  error: string
}
