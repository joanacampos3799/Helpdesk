import { queryOptions } from '@tanstack/react-query'
import type { UsersResponse } from '@helpdesk/shared'
import { api } from '@/helpers/api'

/**
 * GET /api/users (admin only). Used by the Users page and, for the admin, by
 * the ticket pages' assignee lists.
 */
export const usersQuery = queryOptions({
  queryKey: ['users'],
  queryFn: async ({ signal }) =>
    (await api.get<UsersResponse>('/users', { signal })).data,
})
