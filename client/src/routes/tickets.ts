import { queryOptions } from '@tanstack/react-query'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { ticketListQuerySchema, updateTicketSchema } from '@helpdesk/shared'
import type {
  TicketListQuery,
  TicketResponse,
  TicketsResponse,
} from '@helpdesk/shared'
import { api, throwRouteError } from '@/lib/api'
import { invalidResult, sendChange } from '@/lib/action-result'
import type { ActionResult } from '@/lib/action-result'
import { queryClient } from '@/lib/query-client'

/** Key prefix of every ticket query, to refetch them all after a change. */
const TICKETS_KEY = ['tickets'] as const

/** GET /api/tickets with the given filters, sorting and page. */
export function ticketsQuery(query: TicketListQuery) {
  return queryOptions({
    queryKey: [...TICKETS_KEY, 'list', query],
    queryFn: async ({ signal }) =>
      (await api.get<TicketsResponse>('/tickets', { params: query, signal }))
        .data,
  })
}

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

/** Loader of /tickets/:ticketId. A missing ticket shows the error page. */
export async function ticketLoader({ request, params }: LoaderFunctionArgs) {
  try {
    await queryClient.query({
      ...ticketQuery(params.ticketId ?? ''),
      staleTime: 'static',
    })
  } catch (error) {
    throwRouteError(error, request)
  }
  return null
}

/** What `ticketAction` returns to the detail page's fetcher. */
export type TicketActionData = ActionResult

/**
 * Action of /tickets/:ticketId: changes status, category or assignee
 * (PATCH /api/tickets/:id). Sent fields only; an empty category or assignee
 * clears it. Refused changes (400, 403, 404, 409) come back as the API's
 * message; on success every ticket query is refetched.
 */
export async function ticketAction({
  request,
  params,
}: ActionFunctionArgs): Promise<TicketActionData> {
  if (request.method.toUpperCase() !== 'PATCH') {
    throw new Response('Method not allowed', { status: 405 })
  }
  const form = await request.formData()
  const field = (name: string) => {
    const value = form.get(name)
    if (typeof value !== 'string') return undefined
    return value === '' ? null : value
  }
  const parsed = updateTicketSchema.safeParse({
    status: field('status') ?? undefined,
    category: field('category'),
    assignedToId: field('assignedToId'),
  })
  if (!parsed.success) return invalidResult(parsed.error, 'Invalid change.')

  const result = await sendChange(
    request,
    () =>
      api.patch<TicketResponse>(
        `/tickets/${encodeURIComponent(params.ticketId ?? '')}`,
        parsed.data,
      ),
    {
      fallback: 'Could not save the ticket.',
      inlineStatuses: [400, 403, 404, 409],
    },
  )
  if (result.ok) await queryClient.invalidateQueries({ queryKey: TICKETS_KEY })
  return result
}
