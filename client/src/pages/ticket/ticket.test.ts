import { afterEach, describe, expect, test, vi } from 'vitest'
import type { LoaderFunctionArgs } from 'react-router'
import { Role, TicketCategory, TicketStatus } from '@helpdesk/shared'
import type { TicketDetail, UsersResponse } from '@helpdesk/shared'
import { api } from '@/helpers/api'
import { queryClient } from '@/helpers/query-client'
import { ticketQuery } from '@/pages/ticket/queries/ticket'
import { usersQuery } from '@/pages/users/queries/users'
import { ticketLoader } from './ticket'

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
