import type { LoaderFunctionArgs } from 'react-router'
import { ticketListQuerySchema } from '@helpdesk/shared'
import type { TicketListQuery } from '@helpdesk/shared'
import { throwRouteError } from '@/helpers/api'
import { queryClient } from '@/helpers/query-client'
import { ticketsQuery } from '@/pages/tickets/queries/tickets'

/**
 * The ticket list's filters, sorting and page from the URL's search params,
 * with the API's defaults. Invalid values (e.g. from an edited link) are
 * dropped instead of failing the page.
 */
export function parseTicketListParams(
  searchParams: URLSearchParams,
): TicketListQuery {
  const values: Record<string, string> = Object.fromEntries(searchParams)
  for (;;) {
    const parsed = ticketListQuerySchema.safeParse(values)
    if (parsed.success) return parsed.data
    const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]))
    const before = Object.keys(values).length
    for (const key of Object.keys(values)) {
      if (invalid.has(key)) delete values[key]
    }
    // Nothing left to drop: fall back to every default.
    if (Object.keys(values).length === before) {
      return ticketListQuerySchema.parse({})
    }
  }
}

/** Loader of /tickets: fills the cache with the page the URL asks for. */
export async function ticketsLoader({ request }: LoaderFunctionArgs) {
  const query = parseTicketListParams(new URL(request.url).searchParams)
  try {
    await queryClient.query({ ...ticketsQuery(query), staleTime: 'static' })
  } catch (error) {
    throwRouteError(error, request)
  }
  return null
}
