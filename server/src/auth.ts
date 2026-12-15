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
/**
 * Header that carries the client's IP to Better Auth. createApp() sets it from
 * Express's `req.ip` (which follows the `trust proxy` setting) and overwrites
 * whatever the client sent, so it cannot be spoofed. Better Auth's default,
 * X-Forwarded-For, can be set by any client.
 */
export const CLIENT_IP_HEADER = 'x-helpdesk-client-ip'

export function createAuth({
  rateLimit = true,
  ...options
}: Pick<BetterAuthOptions, 'secret' | 'baseURL'> & {
  database: NonNullable<BetterAuthOptions['database']>
  /**
   * Limit requests per client IP (sign-in: 3 per 10 seconds). On by default in
   * every environment; Better Auth would otherwise enable it only when
   * NODE_ENV=production. Tests that sign in repeatedly turn it off.
   */
  rateLimit?: boolean
}) {
  return betterAuth({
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
      },
    },
    trustedOrigins: [process.env.CLIENT_ORIGIN ?? 'http://localhost:5173'],
  })
}

export type Auth = ReturnType<typeof createAuth>
