import { Form, Link, Outlet, useNavigation } from 'react-router'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/routes/auth'

/** Page frame for logged-in users: nav bar with the user's name and sign out. */
export function AppLayout() {
  const user = useCurrentUser()
  const navigation = useNavigation()
  const signingOut = navigation.formAction === '/logout'

  return (
    <div className="min-h-svh">
      <header className="border-b">
        <nav className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link to="/" className="font-semibold">
            Helpdesk
          </Link>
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
