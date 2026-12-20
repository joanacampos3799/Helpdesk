import { Form, Link, Outlet, useNavigation } from 'react-router'
import { Role } from '@helpdesk/shared'
import { Button } from '@/components/ui/button'
import { NavItem } from '@/components/NavItem'
import { useCurrentUser } from '@/routes/auth'

/** Page frame for logged-in users: nav bar with links (admin-only ones by role), the user's name and sign out. */
export function AppLayout() {
  const user = useCurrentUser()
  const navigation = useNavigation()
  const signingOut = navigation.formAction === '/logout'

  return (
    <div className="min-h-svh">
      <header className="border-b">
        <nav className="flex h-14 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="font-semibold">
              Helpdesk
            </Link>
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
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
