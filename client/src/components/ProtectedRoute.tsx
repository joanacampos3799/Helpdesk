import { Navigate, Outlet, useLocation, useRouteLoaderData } from 'react-router'
import type { Role } from '@helpdesk/shared'
import { APP_ROUTE_ID } from '@/routes/auth'
import type { sessionLoader } from '@/routes/auth'

interface ProtectedRouteProps {
  /** Roles allowed to see the child routes. Omit to allow any logged-in user. */
  roles?: readonly Role[]
}

/**
 * Route component that only renders its child routes for a logged-in user,
 * optionally with one of `roles`.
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

  const role = session.user.role
  if (roles && (!role || !roles.includes(role))) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Not allowed</h1>
        <p className="text-muted-foreground">
          You don&apos;t have access to this page.
        </p>
      </div>
    )
  }

  return <Outlet />
}
