import { Form, Link, Outlet, useMatches, useNavigation } from 'react-router'
import { Role } from '@helpdesk/shared'
import { cn } from '@/helpers/utils'
import { isFullWidth } from '@/helpers/route-handle'
import { Button } from '@/ui/button'
import { NavItem } from '@/ui/NavItem'
import { useCurrentUser } from '@/hooks/useCurrentUser'

/**
 * Page frame for logged-in users: nav bar with links (admin-only ones by role),
 * the user's name and sign out. Pages are centred in a `max-w-7xl` column,
 * unless their route's handle asks for `fullWidth` (see `RouteHandle`).
 */
export function AppLayout() {
  const user = useCurrentUser()
  const navigation = useNavigation()
  const signingOut = navigation.formAction === '/logout'
  const fullWidth = useMatches().some((match) => isFullWidth(match.handle))

  return (
    <div className="min-h-svh">
      <header className="border-b">
        <nav className="flex h-14 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="font-semibold">
              Helpdesk
            </Link>
            <NavItem to="/dashboard">Dashboard</NavItem>
            <NavItem to="/tickets">Tickets</NavItem>
            {user.role === Role.Admin && <NavItem to="/users">Users</NavItem>}
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">{user.name}</span>
            <Form method="post" action="/logout">
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={signingOut}
              >
                {signingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            </Form>
          </div>
        </nav>
      </header>
      <main
        className={cn(
          'mx-auto py-8',
          // Full-width pages get wider side margins, so they don't run edge
          // to edge on large screens.
          fullWidth ? 'px-4 sm:px-8 lg:px-16' : 'max-w-7xl px-4 sm:px-6',
        )}
      >
        <Outlet />
      </main>
    </div>
  )
}
