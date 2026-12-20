import { queryOptions } from '@tanstack/react-query'
import type { TicketResponse } from '@helpdesk/shared'
import { api } from '@/helpers/api'
import { TICKETS_KEY } from '@/pages/tickets/queries/tickets'

/** GET /api/tickets/:id: one ticket with its body. */
export function ticketQuery(id: string) {
  return queryOptions({
    queryKey: [...TICKETS_KEY, 'detail', id],
    queryFn: async ({ signal }) =>
      (
        await api.get<TicketResponse>(`/tickets/${encodeURIComponent(id)}`, {
          signal,
        })
      ).data,
  })
}
