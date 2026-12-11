import { redirect, useRouteLoaderData } from 'react-router'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { authClient } from '@/lib/auth-client'

/** Route id of the protected layout route, whose loader data is the session. */
export const APP_ROUTE_ID = 'app'

export type Session = typeof authClient.$Infer.Session

/** Only same-site paths, so `?redirectTo=` cannot send users to another site. */
function safeRedirectPath(value: FormDataEntryValue | string | null): string {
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

/**
 * Loader of the protected layout route: every page under it needs a session.
 * Without one, the user goes to /login, which brings them back afterwards.
 * Loaders run again after each navigation and action, so an ended session is
 * noticed on the next one.
 */
export async function sessionLoader({
  request,
}: LoaderFunctionArgs): Promise<Session> {
  const { data, error } = await authClient.getSession()
  if (error) throw new Error(error.message ?? 'Could not check your session.')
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

/** Already signed in: skip the login page. */
export async function loginLoader({ request }: LoaderFunctionArgs) {
  const { data } = await authClient.getSession()
  if (data) {
    throw redirect(
      safeRedirectPath(new URL(request.url).searchParams.get('redirectTo')),
    )
  }
  return null
}

export interface LoginActionData {
  error: string
}

export async function loginAction({ request }: ActionFunctionArgs) {
  const form = await request.formData()
  const { error } = await authClient.signIn.email({
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
  })
  if (error) {
    return {
      error:
        error.status === 401
          ? 'Invalid email or password.'
          : (error.message ?? 'Could not sign in. Please try again.'),
    } satisfies LoginActionData
  }
  return redirect(safeRedirectPath(form.get('redirectTo')))
}

export async function logoutAction() {
  const { error } = await authClient.signOut()
  if (error)
    throw new Error(error.message ?? 'Could not sign out. Please try again.')
  return redirect('/login')
}

/** The logged-in user, for components rendered under the protected layout route. */
export function useCurrentUser(): Session['user'] {
  const session = useRouteLoaderData<typeof sessionLoader>(APP_ROUTE_ID)
  if (!session)
    throw new Error(
      'useCurrentUser must be used under the protected layout route',
    )
  return session.user
}
