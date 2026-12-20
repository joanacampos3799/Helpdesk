import type { ComponentType } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { ActionFunction, RouteObject } from 'react-router'
import { Role } from '@helpdesk/shared'
import { APP_ROUTE_ID } from '@/helpers/session'
import type { Session } from '@/helpers/session'

/** The signed-in user, as `useCurrentUser()` returns it (only the fields pages use). */
export type TestUser = Pick<Session['user'], 'id' | 'name' | 'email' | 'role'>

export const testAdmin: TestUser = {
  id: 'test-admin',
  name: 'Test Admin',
  email: 'admin@example.com',
  role: Role.Admin,
}

export interface RenderWithQueryOptions {
  /**
   * Route path of the page (may have params, e.g. `/tickets/:ticketId`).
   * Default `/`.
   */
  path?: string
  /** URL to open, if it differs from `path` (e.g. `/tickets/7?tab=x`). */
  url?: string
  /** The signed-in user for `useCurrentUser()`. Default `testAdmin`. */
  user?: TestUser
  /**
   * Fills the query cache before rendering, in place of the route's loader,
   * e.g. `(client) => client.setQueryData(usersQuery.queryKey, { users })`.
   * Typed by the query's `queryOptions`.
   */
  seed?: (queryClient: QueryClient) => void
  /**
   * The page route's action, in place of the real one (which calls the API),
   * e.g. a `vi.fn()` that returns what the real action would.
   */
  action?: ActionFunction
  /**
   * Other routes beside the page, e.g. an action-only route a form submits
   * to: `[{ path: '/users/:userId', action: vi.fn(...) }]`.
   */
  routes?: RouteObject[]
}

/**
 * Renders a page component as the app does: in a router, under the protected
 * `app` route that holds the session (so `useCurrentUser()` works), inside a
 * QueryClientProvider with a fresh cache per call.
 *
 * Data comes only from `seed`: cached data never goes stale and failed queries
 * aren't retried, so nothing is fetched unless the test leaves a query empty.
 * The session is passed as hydration data, so the page renders immediately.
 */
export function renderWithQuery(
  Component: ComponentType,
  {
    path = '/',
    url = path,
    user = testAdmin,
    seed,
    action,
    routes = [],
  }: RenderWithQueryOptions = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  })
  seed?.(queryClient)

  const session = { user }
  const router = createMemoryRouter(
    [
      {
        id: APP_ROUTE_ID,
        // Only if the router revalidates (after an action); the first render
        // uses hydrationData.
        loader: () => session,
        children: [{ path, Component, action }, ...routes],
      },
    ],
    {
      initialEntries: [url],
      hydrationData: { loaderData: { [APP_ROUTE_ID]: session } },
    },
  )

  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { ...result, queryClient, router }
}
