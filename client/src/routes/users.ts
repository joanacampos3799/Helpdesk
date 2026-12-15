import { queryOptions } from '@tanstack/react-query'
import axios from 'axios'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { createUserSchema } from '@helpdesk/shared'
import type {
  ApiError,
  CreateUserResponse,
  UsersResponse,
} from '@helpdesk/shared'
import { api, throwRouteError } from '@/lib/api'
import { queryClient } from '@/lib/query-client'

/** GET /api/users (admin only). Shared by the loader and `UsersPage`. */
export const usersQuery = queryOptions({
  queryKey: ['users'],
  queryFn: async ({ signal }) =>
    (await api.get<UsersResponse>('/users', { signal })).data,
})

/**
 * Loader of the admin-only /users page: fills the query cache before the page
 * renders (cached data is used as is; the page refetches it when stale). The
 * API checks the role itself; on 401 or 403, follow its answer.
 */
export async function usersLoader({ request }: LoaderFunctionArgs) {
  try {
    await queryClient.query({ ...usersQuery, staleTime: 'static' })
  } catch (error) {
    throwRouteError(error, request)
  }
  return null
}

export type CreateUserActionData = { ok: true } | { ok: false; error: string }

/**
 * Action of the /users page: creates an agent (POST /api/users), then
 * refetches the user list so the new user shows. The dialog submits here with
 * a fetcher and closes itself when `ok` is true.
 */
export async function createUserAction({
  request,
}: ActionFunctionArgs): Promise<CreateUserActionData> {
  const form = await request.formData()
  // The form validates first with the same schema (from @helpdesk/shared,
  // which the server uses too); this catches submissions that skipped it.
  const parsed = createUserSchema.safeParse({
    name: form.get('name'),
    email: form.get('email'),
    password: form.get('password'),
  })
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Check the user details.',
    }
  }

  try {
    await api.post<CreateUserResponse>('/users', parsed.data)
  } catch (error) {
    // 400 (invalid details) and 409 (email taken): show the API's message.
    const status = axios.isAxiosError(error) ? error.response?.status : null
    if (
      axios.isAxiosError<ApiError>(error) &&
      (status === 400 || status === 409)
    ) {
      return {
        ok: false,
        error: error.response?.data?.error ?? 'Could not create the user.',
      }
    }
    // 401 → login, 403 → home, anything else → error page.
    throwRouteError(error, request)
  }

  await queryClient.invalidateQueries({ queryKey: usersQuery.queryKey })
  return { ok: true }
}
