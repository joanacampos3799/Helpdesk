import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { Role } from '@helpdesk/shared'
import { APP_ROUTE_ID } from '@/helpers/session'
import { testAdmin } from '@/test/render'
import type { TestUser } from '@/test/render'
import { ProtectedRoute } from './ProtectedRoute'

const agent: TestUser = {
  id: 'user-bo',
  name: 'Bo Agent',
  email: 'bo@example.com',
  role: Role.Agent,
}

/**
 * Routes shaped like router.tsx: the `app` route holds the session (`null`:
 * signed out) and guards its pages; /users is admin-only.
 */
function renderAt(url: string, user: TestUser | null) {
  const session = user && { user }
  const router = createMemoryRouter(
    [
      { path: '/login', element: <p>Login page</p> },
      {
        id: APP_ROUTE_ID,
        loader: () => session,
        Component: ProtectedRoute,
        children: [
          { index: true, element: <p>Home page</p> },
          {
            element: <ProtectedRoute roles={[Role.Admin]} />,
            children: [{ path: '/users', element: <p>Users page</p> }],
          },
        ],
      },
    ],
    {
      initialEntries: [url],
      hydrationData: { loaderData: { [APP_ROUTE_ID]: session } },
    },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('ProtectedRoute', () => {
  test('the admin sees an admin-only page', () => {
    renderAt('/users', testAdmin)
    expect(screen.getByText('Users page')).toBeInTheDocument()
  })

  test('an agent who opens an admin-only page is sent home', () => {
    const router = renderAt('/users', agent)
    expect(screen.getByText('Home page')).toBeInTheDocument()
    expect(screen.queryByText('Users page')).toBeNull()
    expect(router.state.location.pathname).toBe('/')
  })

  test('any signed-in user sees a page without roles', () => {
    renderAt('/', agent)
    expect(screen.getByText('Home page')).toBeInTheDocument()
  })

  test('signed out: goes to /login and back to the page afterwards', () => {
    const router = renderAt('/users?x=1', null)
    expect(screen.getByText('Login page')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe(
      `?redirectTo=${encodeURIComponent('/users?x=1')}`,
    )
  })
})
