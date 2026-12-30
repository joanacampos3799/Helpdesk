import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { createReplySchema, Role, updateTicketSchema } from '@helpdesk/shared'
import type {
  CreateReplyResponse,
  PolishReplyResponse,
  TicketResponse,
  TicketSummaryResponse,
} from '@helpdesk/shared'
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

/** What `ticketAction` returns for a polish request: the improved draft. */
export type PolishActionData =
  { ok: true; body: string } | { ok: false; error: string }

/** The `intent` field of a POST that asks to polish the draft. */
export const POLISH_INTENT = 'polish'

/** What `ticketAction` returns for a summary request: the AI's summary. */
export type SummaryActionData =
  { ok: true; summary: string } | { ok: false; error: string }

/** The `intent` field of a POST that asks for a summary of the ticket. */
export const SUMMARIZE_INTENT = 'summarize'

/**
 * Action of /tickets/:ticketId:
 * - PATCH (the property selects): see `updateTicketAction`.
 * - POST with `intent=polish` (the reply form's Polish button): see
 *   `polishAction`.
 * - POST with `intent=summarize` (the Summarize button): see
 *   `summarizeAction`.
 * - Other POSTs (the reply form): see `replyAction`.
 */
export async function ticketAction(
  args: ActionFunctionArgs,
): Promise<TicketActionData | PolishActionData | SummaryActionData> {
  switch (args.request.method.toUpperCase()) {
    case 'PATCH':
      return updateTicketAction(args)
    case 'POST': {
      const form = await args.request.clone().formData()
      switch (form.get('intent')) {
        case POLISH_INTENT:
          return polishAction(args)
        case SUMMARIZE_INTENT:
          return summarizeAction(args)
        default:
          return replyAction(args)
      }
    }
    default:
      throw new Response('Method not allowed', { status: 405 })
  }
}

/** The ticket's API path, from the route's `:ticketId`. */
function ticketPath(params: ActionFunctionArgs['params']) {
  return `/tickets/${encodeURIComponent(params.ticketId ?? '')}`
}

/**
 * Adds a reply (POST /api/tickets/:id/replies) from the form's `body`. An
 * invalid body or a refusal (400, 404) comes back as a message for the form;
 * on success every ticket query is refetched, so the thread shows the reply.
 */
async function replyAction({
  request,
  params,
}: ActionFunctionArgs): Promise<TicketActionData> {
  const form = await request.formData()
  const parsed = createReplySchema.safeParse({ body: form.get('body') })
  if (!parsed.success) return invalidResult(parsed.error, 'Invalid reply.')

  const result = await sendChange(
    request,
    () =>
      api.post<CreateReplyResponse>(
        `${ticketPath(params)}/replies`,
        parsed.data,
      ),
    { fallback: 'Could not send the reply.', inlineStatuses: [400, 404] },
  )
  if (result.ok) await queryClient.invalidateQueries({ queryKey: TICKETS_KEY })
  return result
}

/**
 * Asks the AI to improve the draft in `body` (POST
 * /api/tickets/:id/replies/polish). Saves nothing and refetches nothing.
 * An invalid draft, a missing ticket or the AI failing or being unavailable
 * (400, 404, 502, 503) comes back as a message for the form.
 */
async function polishAction({
  request,
  params,
}: ActionFunctionArgs): Promise<PolishActionData> {
  const form = await request.formData()
  const parsed = createReplySchema.safeParse({ body: form.get('body') })
  if (!parsed.success) return invalidResult(parsed.error, 'Invalid reply.')

  let polished = ''
  const result = await sendChange(
    request,
    async () => {
      const { data } = await api.post<PolishReplyResponse>(
        `${ticketPath(params)}/replies/polish`,
        parsed.data,
      )
      polished = data.body
    },
    {
      fallback: 'Could not polish the reply.',
      inlineStatuses: [400, 404, 502, 503],
    },
  )
  return result.ok ? { ok: true, body: polished } : result
}

/**
 * Asks the AI for a summary of the ticket and its replies (POST
 * /api/tickets/:id/summary). A new one every time; saves nothing and
 * refetches nothing. A missing ticket or the AI failing or being unavailable
 * (404, 502, 503) comes back as a message to show.
 */
async function summarizeAction({
  request,
  params,
}: ActionFunctionArgs): Promise<SummaryActionData> {
  let summary = ''
  const result = await sendChange(
    request,
    async () => {
      const { data } = await api.post<TicketSummaryResponse>(
        `${ticketPath(params)}/summary`,
      )
      summary = data.summary
    },
    {
      fallback: 'Could not summarize the ticket.',
      inlineStatuses: [404, 502, 503],
    },
  )
  return result.ok ? { ok: true, summary } : result
}

/**
 * Changes status, category or assignee (PATCH /api/tickets/:id). Sent fields
 * only; an empty category or assignee clears it. Refused changes (400, 403,
 * 404, 409) come back as the API's message; on success every ticket query is
 * refetched.
 */
async function updateTicketAction({
  request,
  params,
}: ActionFunctionArgs): Promise<TicketActionData> {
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
    () => api.patch<TicketResponse>(ticketPath(params), parsed.data),
    {
      fallback: 'Could not save the ticket.',
      inlineStatuses: [400, 403, 404, 409],
    },
  )
  if (result.ok) await queryClient.invalidateQueries({ queryKey: TICKETS_KEY })
  return result
}
