import { Form, Link, Outlet, useNavigation } from 'react-router'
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
            <span className="text-sm text-neutral-500">{user.name}</span>
            <Form method="post" action="/logout">
              <button
                type="submit"
                disabled={signingOut}
                className="h-8 rounded-md border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400 disabled:pointer-events-none disabled:opacity-50"
              >
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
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
