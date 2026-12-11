import { betterAuth } from 'better-auth'
import type { BetterAuthOptions } from 'better-auth'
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
export function createAuth(
  options: Pick<BetterAuthOptions, 'secret' | 'baseURL'> & {
    database: NonNullable<BetterAuthOptions['database']>
  },
) {
  return betterAuth({
    ...options,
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
      },
    },
    trustedOrigins: [process.env.CLIENT_ORIGIN ?? 'http://localhost:5173'],
  })
}

export type Auth = ReturnType<typeof createAuth>
