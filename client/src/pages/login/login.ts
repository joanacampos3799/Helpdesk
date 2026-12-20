import { redirect } from 'react-router'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import * as z from 'zod'
import { authClient } from '@/helpers/auth-client'
import { queryClient } from '@/helpers/query-client'
import { safeRedirectPath } from '@/helpers/session'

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
