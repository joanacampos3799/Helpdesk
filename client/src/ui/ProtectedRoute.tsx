import { Navigate, Outlet, useLocation, useRouteLoaderData } from 'react-router'
import type { Role } from '@helpdesk/shared'
import { APP_ROUTE_ID } from '@/helpers/session'
import type { sessionLoader } from '@/helpers/session'

interface ProtectedRouteProps {
  /** Roles allowed to see the child routes. Omit to allow any logged-in user. */
  roles?: readonly Role[]
}

/**
 * Route component that only renders its child routes for a logged-in user,
 * optionally with one of `roles`. A user without one of `roles` is redirected
 * to the home page.
 *
 * The session itself is loaded by `sessionLoader` on the route with id `app`,
 * which already redirects to /login before anything renders; the redirect here
 * is a fallback in case this is used where that loader has not run.
 *
 * This only hides pages in the UI: the API must still check the role itself.
 *
 * Usage in router.tsx:
 *   { id: APP_ROUTE_ID, loader: sessionLoader, Component: ProtectedRoute, children: [...] }
 *   { element: <ProtectedRoute roles={[Role.Admin]} />, children: [...admin pages] }
 */
export function ProtectedRoute({ roles }: ProtectedRouteProps) {
  const session = useRouteLoaderData<typeof sessionLoader>(APP_ROUTE_ID)
  const location = useLocation()

  if (!session) {
    const target = location.pathname + location.search
    return (
      <Navigate
        to={
          target === '/'
            ? '/login'
            : `/login?redirectTo=${encodeURIComponent(target)}`
        }
        replace
      />
    )
  }

  // Signed in but without one of the roles: send them to the home page.
  const role = session.user.role
  if (roles && (!role || !roles.includes(role))) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
