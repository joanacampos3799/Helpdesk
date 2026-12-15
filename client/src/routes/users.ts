import { redirect } from 'react-router'
import type { LoaderFunctionArgs } from 'react-router'
import type { ApiError, UsersResponse } from '@helpdesk/shared'

/**
 * Loader of the admin-only /users page. The API checks the role itself; if
 * the session ended or the user is no longer an admin, follow its answer.
 */
export async function usersLoader({
  request,
}: LoaderFunctionArgs): Promise<UsersResponse> {
  const res = await fetch('/api/users', { signal: request.signal })

  if (res.status === 401) {
    const url = new URL(request.url)
    throw redirect(
      `/login?redirectTo=${encodeURIComponent(url.pathname + url.search)}`,
    )
  }
  if (res.status === 403) throw redirect('/')
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiError | null
    throw new Error(body?.error ?? 'Could not load the users.')
  }
  return (await res.json()) as UsersResponse
}
