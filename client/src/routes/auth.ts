import { redirect, useRouteLoaderData } from 'react-router'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import * as z from 'zod'
import { authClient } from '@/lib/auth-client'
import { queryClient } from '@/lib/query-client'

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

/** Login form fields. Used by the form (React Hook Form) and again by the action. */
export const loginSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
})

export type LoginValues = z.infer<typeof loginSchema>

export interface LoginActionData {
  error: string
}

export async function loginAction({ request }: ActionFunctionArgs) {
  const form = await request.formData()
  // The form validates first; this catches submissions that skipped it.
  const parsed = loginSchema.safeParse({
    email: form.get('email'),
    password: form.get('password'),
  })
  if (!parsed.success) {
    return {
      error: 'Enter a valid email address and password.',
    } satisfies LoginActionData
  }

  const { error } = await authClient.signIn.email(parsed.data)
  if (error) {
    return {
      error:
        error.status === 401
          ? 'Invalid email or password.'
          : (error.message ?? 'Could not sign in. Please try again.'),
    } satisfies LoginActionData
  }
  // Nothing cached for a previous user may show for this one.
  queryClient.clear()
  return redirect(safeRedirectPath(form.get('redirectTo')))
}

export async function logoutAction() {
  const { error } = await authClient.signOut()
  if (error)
    throw new Error(error.message ?? 'Could not sign out. Please try again.')
  queryClient.clear()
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
