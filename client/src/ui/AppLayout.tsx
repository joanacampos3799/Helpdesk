import { Form, Link, Outlet, useMatches, useNavigation } from 'react-router'
import {
  InboxIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  UsersIcon,
} from 'lucide-react'
import { Role } from '@helpdesk/shared'
import { initials } from '@/helpers/format'
import { cn } from '@/helpers/utils'
import { isFullWidth } from '@/helpers/route-handle'
import { Button } from '@/ui/button'
import { Logo } from '@/ui/Logo'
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
        <nav className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link
              to="/"
              className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-foreground hover:no-underline"
            >
              <Logo />
              Helpdesk
            </Link>
            <div className="flex items-center gap-1 rounded-full bg-muted p-1">
              <NavItem to="/dashboard" icon={LayoutDashboardIcon}>
                Dashboard
              </NavItem>
              <NavItem to="/tickets" icon={InboxIcon}>
                Tickets
              </NavItem>
              {user.role === Role.Admin && (
                <NavItem to="/users" icon={UsersIcon}>
                  Users
                </NavItem>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="grid size-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
            >
              {initials(user.name)}
            </span>
            <span className="text-sm font-semibold">{user.name}</span>
            <Form method="post" action="/logout">
              <Button
                type="submit"
                variant="outline"
                className="rounded-full"
                disabled={signingOut}
              >
                <LogOutIcon aria-hidden />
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
