import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { Role, updateTicketSchema } from '@helpdesk/shared'
import type { TicketResponse } from '@helpdesk/shared'
import { api, throwRouteError } from '@/helpers/api'
import { invalidResult, sendChange } from '@/helpers/action-result'
import type { ActionResult } from '@/helpers/action-result'
import { queryClient } from '@/helpers/query-client'
import { getSession } from '@/helpers/session'
import { ticketQuery } from '@/pages/ticket/queries/ticket'
import { TICKETS_KEY } from '@/pages/tickets/queries/tickets'
import { usersQuery } from '@/pages/users/queries/users'

/**
 * Loader of /tickets/:ticketId: the ticket and, for the admin, the users the
 * assignee select offers. A missing ticket shows the error page.
 */
export async function ticketLoader({ request, params }: LoaderFunctionArgs) {
  try {
    await Promise.all([
      queryClient.query({
        ...ticketQuery(params.ticketId ?? ''),
        staleTime: 'static',
      }),
      // Only the admin may list users (agents only take or give back).
      getSession(request).then(async (session) => {
        if (session?.user.role === Role.Admin) {
          await queryClient.query({ ...usersQuery, staleTime: 'static' })
        }
      }),
    ])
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
