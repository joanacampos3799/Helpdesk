import { queryOptions } from '@tanstack/react-query'
import type { LoaderFunctionArgs } from 'react-router'
import type { UsersResponse } from '@helpdesk/shared'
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
