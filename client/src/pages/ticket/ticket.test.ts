import { afterEach, describe, expect, test, vi } from 'vitest'
import { AxiosError } from 'axios'
import type { AxiosResponse } from 'axios'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { Role, TicketCategory, TicketStatus } from '@helpdesk/shared'
import type { TicketDetail, UsersResponse } from '@helpdesk/shared'
import { api } from '@/helpers/api'
import { queryClient } from '@/helpers/query-client'
import { ticketQuery } from '@/pages/ticket/queries/ticket'
import { TICKETS_KEY } from '@/pages/tickets/queries/tickets'
import { usersQuery } from '@/pages/users/queries/users'
import { ticketAction, ticketLoader } from './ticket'

// Better Auth's client is a proxy that vi.spyOn can't wrap: mock the module.
const { getSessionMock } = vi.hoisted(() => ({ getSessionMock: vi.fn() }))
vi.mock('@/helpers/auth-client', () => ({
  authClient: { getSession: getSessionMock },
}))

const ticket: TicketDetail = {
  id: 41,
  subject: 'Cannot submit my assignment on Moodle',
  status: TicketStatus.Open,
  category: TicketCategory.GeneralQuestion,
  senderEmail: 'lena.fischer@uni.example',
  senderName: 'Lena Fischer',
  assignedTo: null,
  body: 'Hello',
  bodyHtml: null,
  replies: [],
  createdAt: '2026-12-20T13:13:13.000Z',
  updatedAt: '2026-12-20T13:13:13.000Z',
}

const users: UsersResponse = {
  users: [
    {
      id: 'user-bo',
      name: 'Bo Agent',
      email: 'bo@example.com',
      role: Role.Agent,
      createdAt: '2026-10-02T09:00:00.000Z',
    },
  ],
}

/** Signs in as a user with `role` (what authClient.getSession returns). */
function signedInAs(role: Role) {
  getSessionMock.mockResolvedValue({
    data: { user: { id: 'user-me', role }, session: {} },
    error: null,
  })
}

/** Answers the API's GETs: the ticket and the users list. */
function stubApi() {
  return vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url === `/tickets/${ticket.id}`) return { data: { ticket } }
    if (url === '/users') return { data: users }
    throw new Error(`Unexpected GET ${url}`)
  })
}

function runLoader() {
  return ticketLoader({
    request: new Request(`http://localhost/tickets/${ticket.id}`),
    params: { ticketId: String(ticket.id) },
  } as unknown as LoaderFunctionArgs)
}

afterEach(() => {
  vi.restoreAllMocks()
  getSessionMock.mockReset()
  queryClient.clear()
})

describe('ticketLoader', () => {
  test('for the admin, loads the ticket and the users', async () => {
    signedInAs(Role.Admin)
    const get = stubApi()

    await runLoader()

    expect(queryClient.getQueryData(ticketQuery('41').queryKey)).toEqual({
      ticket,
    })
    expect(queryClient.getQueryData(usersQuery.queryKey)).toEqual(users)
    expect(get).toHaveBeenCalledTimes(2)
  })

  test('for an agent, loads the ticket only (agents may not list users)', async () => {
    signedInAs(Role.Agent)
    const get = stubApi()

    await runLoader()

    expect(queryClient.getQueryData(ticketQuery('41').queryKey)).toEqual({
      ticket,
    })
    expect(queryClient.getQueryData(usersQuery.queryKey)).toBeUndefined()
    expect(get).toHaveBeenCalledTimes(1)
    expect(get.mock.calls[0]?.[0]).toBe(`/tickets/${ticket.id}`)
  })
})

/** Runs ticketAction for a PATCH with `fields` as its form data. */
function runAction(fields: Record<string, string>) {
  return ticketAction({
    request: new Request(`http://localhost/tickets/${ticket.id}`, {
      method: 'PATCH',
      body: new URLSearchParams(fields),
    }),
    params: { ticketId: String(ticket.id) },
  } as unknown as ActionFunctionArgs)
}

describe('ticketAction', () => {
  test('sends only the field that changed', async () => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { ticket } })

    expect(await runAction({ status: TicketStatus.Resolved })).toEqual({
      ok: true,
    })
    expect(await runAction({ category: TicketCategory.RefundRequest })).toEqual(
      { ok: true },
    )
    expect(patch.mock.calls).toEqual([
      [`/tickets/${ticket.id}`, { status: TicketStatus.Resolved }],
      [`/tickets/${ticket.id}`, { category: TicketCategory.RefundRequest }],
    ])
  })

  test('an empty category clears it (sent as null)', async () => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { ticket } })

    await runAction({ category: '' })
    expect(patch).toHaveBeenCalledWith(`/tickets/${ticket.id}`, {
      category: null,
    })
  })

  test('refuses an unknown status or category without calling the API', async () => {
    const patch = vi.spyOn(api, 'patch')

    const invalid: Record<string, string>[] = [
      { status: 'pending' },
      { category: 'billing' },
    ]
    for (const fields of invalid) {
      const result = await runAction(fields)
      expect(result.ok, JSON.stringify(fields)).toBe(false)
    }
    expect(patch).not.toHaveBeenCalled()
  })
})

/** Runs ticketAction for a POST (the reply form) with `fields`. */
function runReplyAction(fields: Record<string, string>) {
  return ticketAction({
    request: new Request(`http://localhost/tickets/${ticket.id}`, {
      method: 'POST',
      body: new URLSearchParams(fields),
    }),
    params: { ticketId: String(ticket.id) },
  } as unknown as ActionFunctionArgs)
}

describe('ticketAction (reply)', () => {
  test('posts the trimmed reply and refetches the ticket queries', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    expect(await runReplyAction({ body: '  Hello there  ' })).toEqual({
      ok: true,
    })
    expect(post).toHaveBeenCalledWith(`/tickets/${ticket.id}/replies`, {
      body: 'Hello there',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: TICKETS_KEY })
  })

  test('refuses a blank or missing reply without calling the API', async () => {
    const post = vi.spyOn(api, 'post')

    expect(await runReplyAction({ body: '  ' })).toEqual({
      ok: false,
      error: 'Write a reply.',
    })
    expect((await runReplyAction({})).ok).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })

  test("returns the API's message when it refuses the reply", async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('Not Found', '404', undefined, undefined, {
        status: 404,
        data: { error: 'Ticket not found.' },
      } as AxiosResponse),
    )

    expect(await runReplyAction({ body: 'Hello' })).toEqual({
      ok: false,
      error: 'Ticket not found.',
    })
  })
})

describe('ticketAction (polish)', () => {
  test('posts the trimmed draft to the polish endpoint and returns the polished text, refetching nothing', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { body: 'Hi Lena, try again now.' } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    expect(
      await runReplyAction({ intent: 'polish', body: '  try again  ' }),
    ).toEqual({ ok: true, body: 'Hi Lena, try again now.' })
    expect(post).toHaveBeenCalledWith(`/tickets/${ticket.id}/replies/polish`, {
      body: 'try again',
    })
    expect(invalidate).not.toHaveBeenCalled()
  })

  test('refuses a blank draft without calling the API', async () => {
    const post = vi.spyOn(api, 'post')

    expect(await runReplyAction({ intent: 'polish', body: ' ' })).toEqual({
      ok: false,
      error: 'Write a reply.',
    })
    expect(post).not.toHaveBeenCalled()
  })

  test("returns the API's message when the AI fails or is unavailable", async () => {
    for (const [status, error] of [
      [502, 'Could not polish the reply. Try again.'],
      [503, 'Polishing is not available right now.'],
    ] as const) {
      vi.spyOn(api, 'post').mockRejectedValueOnce(
        new AxiosError('Failed', String(status), undefined, undefined, {
          status,
          data: { error },
        } as AxiosResponse),
      )
      expect(await runReplyAction({ intent: 'polish', body: 'Hello' })).toEqual(
        { ok: false, error },
      )
    }
  })

  test("returns the API's message for a missing ticket", async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('Not Found', '404', undefined, undefined, {
        status: 404,
        data: { error: 'Ticket not found.' },
      } as AxiosResponse),
    )

    expect(await runReplyAction({ intent: 'polish', body: 'Hello' })).toEqual({
      ok: false,
      error: 'Ticket not found.',
    })
  })

  test('sends a signed-out user to the login page, back to the ticket after', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', '401', undefined, undefined, {
        status: 401,
        data: { error: 'Not authenticated' },
      } as AxiosResponse),
    )

    const thrown = await runReplyAction({ intent: 'polish', body: 'Hello' })
      .then(() => null)
      .catch((error: unknown) => error)
    expect(thrown).toBeInstanceOf(Response)
    expect((thrown as Response).headers.get('Location')).toBe(
      `/login?redirectTo=${encodeURIComponent(`/tickets/${ticket.id}`)}`,
    )
  })

  test('other failures go to the error page', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('Server Error', '500', undefined, undefined, {
        status: 500,
        data: { error: 'Internal server error' },
      } as AxiosResponse),
    )

    await expect(
      runReplyAction({ intent: 'polish', body: 'Hello' }),
    ).rejects.toThrow('Internal server error')
  })

  test('a POST without intent=polish is a reply, not a polish', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} })

    await runReplyAction({ intent: 'something-else', body: 'Hello' })
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      `/tickets/${ticket.id}/replies`,
    ])
  })
})

describe('ticketAction (summarize)', () => {
  test('posts to the summary endpoint and returns the summary, refetching nothing', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { summary: 'Lena cannot upload.' } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    expect(await runReplyAction({ intent: 'summarize' })).toEqual({
      ok: true,
      summary: 'Lena cannot upload.',
    })
    expect(post.mock.calls).toEqual([[`/tickets/${ticket.id}/summary`]])
    expect(invalidate).not.toHaveBeenCalled()
  })

  test("returns the API's message for a missing ticket or when the AI fails or is unavailable", async () => {
    for (const [status, error] of [
      [404, 'Ticket not found.'],
      [502, 'Could not summarize the ticket. Try again.'],
      [503, 'Summaries are not available right now.'],
    ] as const) {
      vi.spyOn(api, 'post').mockRejectedValueOnce(
        new AxiosError('Failed', String(status), undefined, undefined, {
          status,
          data: { error },
        } as AxiosResponse),
      )
      expect(await runReplyAction({ intent: 'summarize' })).toEqual({
        ok: false,
        error,
      })
    }
  })

  test('sends a signed-out user to the login page, back to the ticket after', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('Unauthorized', '401', undefined, undefined, {
        status: 401,
        data: { error: 'Not authenticated' },
      } as AxiosResponse),
    )

    const thrown = await runReplyAction({ intent: 'summarize' })
      .then(() => null)
      .catch((error: unknown) => error)
    expect(thrown).toBeInstanceOf(Response)
    expect((thrown as Response).headers.get('Location')).toBe(
      `/login?redirectTo=${encodeURIComponent(`/tickets/${ticket.id}`)}`,
    )
  })

  test('other failures go to the error page', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('Server Error', '500', undefined, undefined, {
        status: 500,
        data: { error: 'Internal server error' },
      } as AxiosResponse),
    )

    await expect(runReplyAction({ intent: 'summarize' })).rejects.toThrow(
      'Internal server error',
    )
  })
})

test('ticketAction refuses other methods with 405', async () => {
  const result = ticketAction({
    request: new Request(`http://localhost/tickets/${ticket.id}`, {
      method: 'DELETE',
    }),
    params: { ticketId: String(ticket.id) },
  } as unknown as ActionFunctionArgs)
  await expect(result).rejects.toMatchObject({ status: 405 })
})
