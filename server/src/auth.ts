import { betterAuth } from 'better-auth'
import type { BetterAuthOptions } from 'better-auth'
import { APIError } from 'better-auth/api'
import { Role } from '@helpdesk/shared'

/**
 * Builds the Better Auth instance. The database adapter is passed in so tests
 * can use an in-memory adapter; the app uses Prisma (see db.ts).
 *
 * Sessions live in the database. The cookie cache is deliberately left off
 * (its default) so that a revoked session stops working immediately.
 * `secret` and `baseURL` come from BETTER_AUTH_SECRET / BETTER_AUTH_URL unless
 * passed in.
 */
/**
 * Header that carries the client's IP to Better Auth. createApp() sets it from
 * Express's `req.ip` (which follows the `trust proxy` setting) and overwrites
 * whatever the client sent, so it cannot be spoofed. Better Auth's default,
 * X-Forwarded-For, can be set by any client.
 */
export const CLIENT_IP_HEADER = 'x-helpdesk-client-ip'

export function createAuth({
  rateLimit = process.env.NODE_ENV === 'production',
  ...options
}: Pick<BetterAuthOptions, 'secret' | 'baseURL'> & {
  database: NonNullable<BetterAuthOptions['database']>
  /**
   * Limit requests per client IP (sign-in: 3 per 10 seconds). By default on
   * only when NODE_ENV=production, so production must set it. Tests pass it
   * explicitly.
   */
  rateLimit?: boolean
}) {
  // Filled in below, for the session hook to reach this instance; hooks only
  // run after createAuth() has returned.
  const self: {
    auth?: {
      $context: Promise<{
        internalAdapter: { findUserById(id: string): Promise<unknown> }
      }>
    }
  } = {}
  const auth = betterAuth({
    ...options,
    rateLimit: { enabled: rateLimit },
    advanced: {
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    emailAndPassword: {
      enabled: true,
      // No public sign-up: users are created by the seed script (and later by the admin).
      disableSignUp: true,
    },
    user: {
      additionalFields: {
        // Stored in the `role` column (Prisma enum Role). `input: false` means
        // no auth endpoint accepts it from the client; only server code sets it.
        role: {
          type: [Role.Admin, Role.Agent],
          required: false,
          defaultValue: Role.Agent,
          input: false,
        },
        // Soft delete (see deleteUser() in users.ts). Server-owned and never
        // sent to clients.
        deletedAt: {
          type: 'date',
          required: false,
          input: false,
          returned: false,
        },
        deletedEmail: {
          type: 'string',
          required: false,
          input: false,
          returned: false,
        },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // A deleted user gets no new session, by any sign-in route. The
          // error is the same as for a wrong password, so it doesn't reveal
          // that the account exists.
          // Fails closed: without a request context (server code creating a
          // session directly) it still checks, through this instance.
          async before(session, ctx) {
            const internalAdapter =
              ctx?.context.internalAdapter ??
              (await self.auth!.$context).internalAdapter
            const user = (await internalAdapter.findUserById(
              session.userId,
            )) as { deletedAt?: Date | null } | null
            if (user?.deletedAt) {
              throw APIError.from('UNAUTHORIZED', {
                code: 'INVALID_EMAIL_OR_PASSWORD',
                message: 'Invalid email or password',
              })
            }
          },
        },
      },
    },
    trustedOrigins: [process.env.CLIENT_ORIGIN ?? 'http://localhost:5173'],
  })
  self.auth = auth
  return auth
}

export type Auth = ReturnType<typeof createAuth>
