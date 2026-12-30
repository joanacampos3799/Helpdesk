import { queryOptions } from '@tanstack/react-query'
import type { DashboardQuery, DashboardResponse } from '@helpdesk/shared'
import { api } from '@/helpers/api'
import { TICKETS_KEY } from '@/pages/tickets/queries/tickets'

/** The browser's time zone, so the chart's days are the viewer's days. */
const query: DashboardQuery = {
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
}

/**
 * GET /api/dashboard. Under `TICKETS_KEY`, so a change to a ticket (which
 * invalidates every ticket query) refetches the figures too.
 */
export const dashboardQuery = queryOptions({
  queryKey: [...TICKETS_KEY, 'dashboard', query],
  queryFn: async ({ signal }) =>
    (
      await api.get<DashboardResponse>('/dashboard', {
        params: query,
        signal,
      })
    ).data,
})
