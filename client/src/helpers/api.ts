import axios from 'axios'
import { redirect } from 'react-router'
import type { ApiError } from '@helpdesk/shared'

/**
 * HTTP client for the app's own API. Paths are relative to /api on the page's
 * origin (Vite proxies it in development), so the session cookie is sent.
 * Use it in TanStack Query `queryFn`s; Better Auth calls go through `authClient`.
 */
export const api = axios.create({ baseURL: '/api' })

/**
 * For a loader's `catch`: turns an API error into what the router should do.
 * 401 (session ended) → /login, back here afterwards; 403 (wrong role) → home;
 * anything else → an Error with the API's message, shown by the error page.
 */
export function throwRouteError(error: unknown, request: Request): never {
  if (!axios.isAxiosError<ApiError>(error)) throw error

  if (error.response?.status === 401) {
    const url = new URL(request.url)
    throw redirect(
      `/login?redirectTo=${encodeURIComponent(url.pathname + url.search)}`,
    )
  }
  if (error.response?.status === 403) throw redirect('/')
  throw new Error(
    error.response?.data?.error ?? 'Could not reach the server. Try again.',
  )
}
