import { createAuthClient } from 'better-auth/react'
import { inferAdditionalFields } from 'better-auth/client/plugins'
import { Role } from '@helpdesk/shared'

/**
 * Better Auth client. With no baseURL it calls /api/auth on the page's own
 * origin, which Vite proxies to the API in development. Route loaders and
 * actions in src/routes/auth.ts use it.
 *
 * The `role` field mirrors the additional field declared in server/src/auth.ts,
 * so `session.user.role` is typed on the client.
 */
export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: {
        role: {
          type: [Role.Admin, Role.Agent],
          required: false,
          input: false,
        },
      },
    }),
  ],
})
