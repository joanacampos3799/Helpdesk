import { queryOptions } from '@tanstack/react-query'
import type { TicketListQuery, TicketsResponse } from '@helpdesk/shared'
import { api } from '@/helpers/api'

/**
 * Key prefix of every ticket query (the list's and each ticket's), to
 * refetch them all after a change.
 */
export const TICKETS_KEY = ['tickets'] as const

/** GET /api/tickets with the given filters, sorting and page. */
export function ticketsQuery(query: TicketListQuery) {
  return queryOptions({
    queryKey: [...TICKETS_KEY, 'list', query],
    queryFn: async ({ signal }) =>
      (await api.get<TicketsResponse>('/tickets', { params: query, signal }))
        .data,
  })
}
