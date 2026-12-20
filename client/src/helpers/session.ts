import { redirect } from 'react-router'
import type { LoaderFunctionArgs } from 'react-router'
import { authClient } from '@/helpers/auth-client'
import { queryClient } from '@/helpers/query-client'

/** Route id of the protected layout route, whose loader data is the session. */
export const APP_ROUTE_ID = 'app'

export type Session = typeof authClient.$Infer.Session

/** Only same-site paths, so `?redirectTo=` cannot send users to another site. */
export function safeRedirectPath(
  value: FormDataEntryValue | string | null,
): string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//')
  ) {
    return '/'
  }
  if (value.startsWith('/\\')) return '/'
  return value
}

const sessions = new WeakMap<Request, Promise<Session | null>>()

/**
 * The session for a loader's `request`: one call to the API per navigation,
 * shared by `sessionLoader` and any child loader that needs the user (they
 * run in parallel, so a child can't read `sessionLoader`'s result). Throws if
 * the session can't be checked; `null` when signed out.
 */
export function getSession(request: Request): Promise<Session | null> {
  let session = sessions.get(request)
  if (!session) {
    session = authClient.getSession().then(({ data, error }) => {
      if (error) {
        throw new Error(error.message ?? 'Could not check your session.')
      }
      return data
    })
    sessions.set(request, session)
  }
  return session
}

/**
 * Loader of the protected layout route: every page under it needs a session.
 * Without one, the user goes to /login, which brings them back afterwards.
 * Loaders run again after each navigation and action, so an ended session is
 * noticed on the next one.
 */
export async function sessionLoader({
  request,
}: LoaderFunctionArgs): Promise<Session> {
  const data = await getSession(request)
  if (!data) {
    const url = new URL(request.url)
    const target = url.pathname + url.search
    throw redirect(
      target === '/'
        ? '/login'
        : `/login?redirectTo=${encodeURIComponent(target)}`,
    )
  }
  return data
}

/** Action of /logout (a `<Form method="post" action="/logout">`). */
export async function logoutAction() {
  const { error } = await authClient.signOut()
  if (error)
    throw new Error(error.message ?? 'Could not sign out. Please try again.')
  queryClient.clear()
  return redirect('/login')
}
