// Ticket API tests against a real PostgreSQL database (TEST_DATABASE_URL,
// emptied before each test), so filters, sorting and paging run the real SQL.
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import {
  AI_AGENT_ID,
  REPLY_MAX_LENGTH,
  Role,
  SenderType,
  SUMMARY_MAX_LENGTH,
  TICKET_PAGE_SIZE_DEFAULT,
  TicketCategory,
  TicketStatus,
} from '@helpdesk/shared'
import type {
  ApiError,
  CreateReplyResponse,
  PolishContext,
  PolishReplyResponse,
  TicketDetail,
  TicketResponse,
  TicketsResponse,
  TicketSummaryResponse,
} from '@helpdesk/shared'
import type { ReplyPolisher, TicketSummarizer } from './ai.ts'
import { ensureAiAgent } from './ai-agent.ts'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import type { Prisma } from './generated/prisma/client.ts'
import { POLISH_FAILED, POLISH_UNAVAILABLE } from './replies-router.ts'
import { SUMMARY_FAILED, SUMMARY_UNAVAILABLE } from './tickets-router.ts'
import { resetTestDb, testDb } from './test/db.ts'
import { TICKET_NOT_FOUND } from './tickets.ts'
import { createCredentialUser, deleteUser } from './users.ts'

const auth = createAuth({
  database: prismaAdapter(testDb, { provider: 'postgresql' }),
  secret: 'test-secret-that-is-at-least-32-characters-long',
  baseURL: 'http://127.0.0.1',
  rateLimit: false,
})

const password = 'a-long-password'

let server: Server
let baseUrl: string

/** Stands in for the AI: each test may replace it; records every call. */
let polisher: ReplyPolisher
let polishCalls: { draft: string; context: PolishContext }[]
/** Stands in for the AI summary: each test may replace it; records every call. */
let summarizer: TicketSummarizer
let summaryCalls: TicketDetail[]

beforeEach(async () => {
  await resetTestDb()
  polishCalls = []
  polisher = async (draft) => `Polished: ${draft}`
  summaryCalls = []
  summarizer = async (t) => `Summary of ${t.subject}`
  server = await new Promise<Server>((resolve) => {
    const s = createApp({
      checkDatabase: async () => {},
      auth,
      db: testDb,
      polishReply: (draft, context) => {
        polishCalls.push({ draft, context })
        return polisher(draft, context)
      },
      summarizeTicket: (t) => {
        summaryCalls.push(t)
        return summarizer(t)
      },
    }).listen(0, () => resolve(s))
  })
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(() => server.close())
afterAll(() => testDb.$disconnect())

/** Creates a user and signs them in; returns their id and session cookie. */
async function signedIn(email: string, role: Role = Role.Agent, name = email) {
  const user = await createCredentialUser(auth, { email, password, name, role })
  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  expect(res.status).toBe(200)
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!
  return { id: user.id, cookie }
}

let created = 0

/** Inserts a ticket; each one is created a minute after the previous one. */
async function ticket(data: Partial<Prisma.TicketUncheckedCreateInput> = {}) {
  created++
  return testDb.ticket.create({
    data: {
      subject: `Ticket ${created}`,
      body: `Body ${created}`,
      senderEmail: `student${created}@uni.example`,
      senderName: `Student ${created}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, created)),
      ...data,
    },
  })
}

function get(path: string, cookie?: string) {
  return fetch(`${baseUrl}${path}`, { headers: cookie ? { cookie } : {} })
}

function patch(path: string, cookie: string, body: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method: 'PATCH',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function list(query: string, cookie: string) {
  const res = await get(`/api/tickets${query}`, cookie)
  expect(res.status).toBe(200)
  return (await res.json()) as TicketsResponse
}

/** The subjects of a page of tickets, in order. */
async function subjects(query: string, cookie: string) {
  return (await list(query, cookie)).tickets.map((t) => t.subject)
}

describe('without a session', () => {
  test('every ticket route answers 401', async () => {
    const { id } = await ticket()
    for (const res of [
      await get('/api/tickets'),
      await get(`/api/tickets/${id}`),
      await fetch(`${baseUrl}/api/tickets/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: TicketStatus.Closed }),
      }),
      await fetch(`${baseUrl}/api/tickets/${id}/replies`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body: 'Hello' }),
      }),
      await fetch(`${baseUrl}/api/tickets/${id}/replies/polish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body: 'Hello' }),
      }),
      await fetch(`${baseUrl}/api/tickets/${id}/summary`, { method: 'POST' }),
    ]) {
      expect(res.status).toBe(401)
    }
    expect(summaryCalls).toHaveLength(0)
    expect((await testDb.ticket.findUnique({ where: { id } }))?.status).toBe(
      TicketStatus.Open,
    )
    expect(await testDb.ticketReply.count()).toBe(0)
    expect(polishCalls).toHaveLength(0)
  })
})

describe('a ticket the AI has (new or processing)', () => {
  test('answers 404 on every ticket route and changes nothing', async () => {
    for (const role of [Role.Agent, Role.Admin]) {
      await resetTestDb()
      const { cookie, id: userId } = await signedIn(`${role}@example.com`, role)
      for (const status of [TicketStatus.New, TicketStatus.Processing]) {
        const { id } = await ticket({ status })
        const post = (path: string, body?: unknown) =>
          fetch(`${baseUrl}/api/tickets/${id}${path}`, {
            method: 'POST',
            headers: { cookie, 'content-type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
          })
        for (const res of [
          await get(`/api/tickets/${id}`, cookie),
          // Nobody can pick it up, change it or answer it.
          await patch(`/api/tickets/${id}`, cookie, { assignedToId: userId }),
          await patch(`/api/tickets/${id}`, cookie, {
            status: TicketStatus.Open,
          }),
          await patch(`/api/tickets/${id}`, cookie, {
            category: TicketCategory.RefundRequest,
          }),
          await post('/replies', { body: 'Hello' }),
          await post('/replies/polish', { body: 'Hello' }),
          await post('/summary'),
        ]) {
          expect(res.status, `${role} ${status} ${res.url}`).toBe(404)
          expect((await res.json()) as ApiError).toEqual({
            error: TICKET_NOT_FOUND,
          })
        }
        const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
        expect(saved.status).toBe(status)
        expect(saved.assignedToId).toBeNull()
      }
    }
    expect(await testDb.ticketReply.count()).toBe(0)
    expect(polishCalls).toHaveLength(0)
    expect(summaryCalls).toHaveLength(0)
  })
})

describe('GET /api/tickets', () => {
  test('agents and the admin see the tickets, newest first by default', async () => {
    const agent = await signedIn('agent@example.com')
    const admin = await signedIn('admin@example.com', Role.Admin)
    await ticket({ subject: 'Older' })
    await ticket({ subject: 'Newer' })

    expect(await subjects('', agent.cookie)).toEqual(['Newer', 'Older'])
    expect(await subjects('', admin.cookie)).toEqual(['Newer', 'Older'])
  })

  test('leaves out new and processing tickets: the AI has them', async () => {
    const agent = await signedIn('agent@example.com')
    const admin = await signedIn('admin@example.com', Role.Admin)
    await ticket({ subject: 'Open ticket' })
    await ticket({ subject: 'Resolved by AI', status: TicketStatus.Resolved })
    await ticket({ subject: 'AI waiting', status: TicketStatus.New })
    await ticket({ subject: 'AI answering', status: TicketStatus.Processing })

    for (const { cookie } of [agent, admin]) {
      const body = await list('', cookie)
      expect(body.tickets.map((t) => t.subject)).toEqual([
        'Resolved by AI',
        'Open ticket',
      ])
      expect(body.total).toBe(2)
      expect(await subjects('?q=AI', cookie)).toEqual(['Resolved by AI'])
      expect(await subjects('?assignee=unassigned', cookie)).toHaveLength(2)
    }
  })

  test('returns the list fields, with the assignee name but not their email', async () => {
    const { cookie } = await signedIn('agent@example.com', Role.Agent, 'Ana')
    const assignee = await signedIn('bo@example.com', Role.Agent, 'Bo')
    await ticket({
      subject: 'Refund please',
      status: TicketStatus.Resolved,
      category: TicketCategory.RefundRequest,
      senderEmail: 'sam@uni.example',
      senderName: 'Sam',
      assignedToId: assignee.id,
    })

    const body = await list('', cookie)
    expect(body.total).toBe(1)
    expect(body.tickets[0]).toEqual({
      id: expect.any(Number),
      subject: 'Refund please',
      status: TicketStatus.Resolved,
      category: TicketCategory.RefundRequest,
      senderEmail: 'sam@uni.example',
      senderName: 'Sam',
      assignedTo: { id: assignee.id, name: 'Bo' },
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    })
  })

  test('pages the results and reports the total', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (let i = 0; i < 5; i++) await ticket()

    const page1 = await list('?pageSize=2&sort=id&order=asc', cookie)
    expect(page1).toMatchObject({ total: 5, page: 1, pageSize: 2 })
    const page3 = await list('?pageSize=2&page=3&sort=id&order=asc', cookie)
    expect(page3.tickets).toHaveLength(1)
    expect(page3.tickets[0]!.id).toBeGreaterThan(page1.tickets[1]!.id)
    const beyond = await list('?pageSize=2&page=4', cookie)
    expect(beyond).toMatchObject({ total: 5, tickets: [] })
  })

  test(`sends ${TICKET_PAGE_SIZE_DEFAULT} tickets per page by default`, async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (let i = 0; i < TICKET_PAGE_SIZE_DEFAULT + 2; i++) await ticket()

    const body = await list('', cookie)
    expect(body).toMatchObject({
      total: TICKET_PAGE_SIZE_DEFAULT + 2,
      page: 1,
      pageSize: TICKET_PAGE_SIZE_DEFAULT,
    })
    expect(body.tickets).toHaveLength(TICKET_PAGE_SIZE_DEFAULT)
  })

  test('filters by status', async () => {
    const { cookie } = await signedIn('agent@example.com')
    await ticket({ subject: 'Open one' })
    await ticket({ subject: 'Closed one', status: TicketStatus.Closed })

    expect(await subjects('?status=closed', cookie)).toEqual(['Closed one'])
    expect(await subjects('?status=open', cookie)).toEqual(['Open one'])
  })

  test('filters by category, and `none` finds uncategorized tickets', async () => {
    const { cookie } = await signedIn('agent@example.com')
    await ticket({ subject: 'Refund', category: TicketCategory.RefundRequest })
    await ticket({
      subject: 'Tech',
      category: TicketCategory.TechnicalQuestion,
    })
    await ticket({ subject: 'Unsorted', category: null })

    expect(await subjects('?category=refund_request', cookie)).toEqual([
      'Refund',
    ])
    expect(await subjects('?category=none', cookie)).toEqual(['Unsorted'])
  })

  test('filters by assignee: me, unassigned or a user id', async () => {
    const me = await signedIn('me@example.com')
    const other = await signedIn('other@example.com')
    await ticket({ subject: 'Mine', assignedToId: me.id })
    await ticket({ subject: 'Theirs', assignedToId: other.id })
    await ticket({ subject: 'Nobody' })

    expect(await subjects('?assignee=me', me.cookie)).toEqual(['Mine'])
    expect(await subjects('?assignee=me', other.cookie)).toEqual(['Theirs'])
    expect(await subjects('?assignee=unassigned', me.cookie)).toEqual([
      'Nobody',
    ])
    expect(await subjects(`?assignee=${other.id}`, me.cookie)).toEqual([
      'Theirs',
    ])
  })

  test('searches subject and sender email, ignoring case', async () => {
    const { cookie } = await signedIn('agent@example.com')
    await ticket({ subject: 'Cannot log in to Moodle' })
    await ticket({ subject: 'Fees', senderEmail: 'moodle.fan@uni.example' })
    await ticket({ subject: 'Library card' })

    expect(await subjects('?q=MOODLE&sort=id&order=asc', cookie)).toEqual([
      'Cannot log in to Moodle',
      'Fees',
    ])
    expect(await subjects('?q=%20%20library%20', cookie)).toEqual([
      'Library card',
    ])
  })

  test('combines filters', async () => {
    const { cookie, id } = await signedIn('agent@example.com')
    await ticket({
      subject: 'Match',
      status: TicketStatus.Open,
      assignedToId: id,
    })
    await ticket({
      subject: 'Wrong status',
      status: TicketStatus.Closed,
      assignedToId: id,
    })
    await ticket({ subject: 'Not mine', status: TicketStatus.Open })

    expect(await subjects('?status=open&assignee=me', cookie)).toEqual([
      'Match',
    ])
  })

  test('sorts by each field in both directions', async () => {
    const { cookie } = await signedIn('agent@example.com')
    await ticket({ subject: 'B', status: TicketStatus.Closed })
    await ticket({ subject: 'A', status: TicketStatus.Open })
    await ticket({ subject: 'C', status: TicketStatus.Resolved })

    expect(await subjects('?sort=subject&order=asc', cookie)).toEqual([
      'A',
      'B',
      'C',
    ])
    expect(await subjects('?sort=subject&order=desc', cookie)).toEqual([
      'C',
      'B',
      'A',
    ])
    expect(await subjects('?sort=id&order=asc', cookie)).toEqual([
      'B',
      'A',
      'C',
    ])
    expect(await subjects('?sort=createdAt&order=asc', cookie)).toEqual([
      'B',
      'A',
      'C',
    ])
    // Statuses sort in workflow order: open, resolved, closed.
    expect(await subjects('?sort=status&order=asc', cookie)).toEqual([
      'A',
      'C',
      'B',
    ])
    expect(await subjects('?sort=status&order=desc', cookie)).toEqual([
      'B',
      'C',
      'A',
    ])
  })

  test('sorts by category with uncategorized tickets last either way', async () => {
    const { cookie } = await signedIn('agent@example.com')
    await ticket({ subject: 'None', category: null })
    await ticket({ subject: 'Refund', category: TicketCategory.RefundRequest })
    await ticket({
      subject: 'General',
      category: TicketCategory.GeneralQuestion,
    })

    expect(await subjects('?sort=category&order=asc', cookie)).toEqual([
      'General',
      'Refund',
      'None',
    ])
    expect(await subjects('?sort=category&order=desc', cookie)).toEqual([
      'Refund',
      'General',
      'None',
    ])
  })

  test('sorts by last update', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const first = await ticket({ subject: 'Touched' })
    await ticket({ subject: 'Untouched' })
    await testDb.ticket.update({
      where: { id: first.id },
      data: { status: TicketStatus.Resolved },
    })

    expect(await subjects('?sort=updatedAt&order=desc', cookie)).toEqual([
      'Touched',
      'Untouched',
    ])
  })

  test('empty parameters count as not given', async () => {
    const { cookie } = await signedIn('agent@example.com')
    await ticket()
    const body = await list('?status=&category=&assignee=&q=', cookie)
    expect(body.total).toBe(1)
  })

  test('invalid parameters answer 400 with a message', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (const query of [
      '?status=pending',
      // The AI's statuses are never listed, so they can't be filtered by.
      '?status=new',
      '?status=processing',
      '?category=billing',
      '?sort=password',
      '?order=up',
      '?page=0',
      '?page=abc',
      '?pageSize=101',
      '?status=open&status=closed',
    ]) {
      const res = await get(`/api/tickets${query}`, cookie)
      expect(res.status, query).toBe(400)
      expect(((await res.json()) as ApiError).error, query).toBeString()
    }
  })
})

describe('GET /api/tickets/:id', () => {
  test('returns the ticket with its body and HTML body', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket({
      subject: 'Help',
      senderEmail: 'sam@uni.example',
      senderName: 'Sam',
      body: 'First\nline two',
      bodyHtml: '<p>First<br>line two</p>',
    })

    const res = await get(`/api/tickets/${id}`, cookie)
    expect(res.status).toBe(200)
    const { ticket: body } = (await res.json()) as TicketResponse
    expect(body).toMatchObject({
      id,
      subject: 'Help',
      senderEmail: 'sam@uni.example',
      senderName: 'Sam',
      body: 'First\nline two',
      bodyHtml: '<p>First<br>line two</p>',
    })
  })

  test('returns a null HTML body when the email had none', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()

    const res = await get(`/api/tickets/${id}`, cookie)
    const { ticket: body } = (await res.json()) as TicketResponse
    expect(body.bodyHtml).toBeNull()
  })

  test('a ticket without replies has an empty thread', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()

    const res = await get(`/api/tickets/${id}`, cookie)
    const { ticket: body } = (await res.json()) as TicketResponse
    expect(body.replies).toEqual([])
  })

  test("returns the ticket's replies oldest first, with their sender type and HTML", async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    const other = await ticket()
    // Saved out of order, to check the sorting.
    await testDb.ticketReply.createMany({
      data: [
        {
          ticketId: id,
          senderType: SenderType.Agent,
          body: 'Third',
          createdAt: new Date('2026-01-02T11:00:00Z'),
        },
        {
          ticketId: id,
          senderType: SenderType.Agent,
          body: 'First',
          createdAt: new Date('2026-01-02T09:00:00Z'),
        },
        {
          ticketId: id,
          senderType: SenderType.Student,
          body: 'Second',
          bodyHtml: '<p>Second</p>',
          createdAt: new Date('2026-01-02T10:00:00Z'),
        },
        { ticketId: other.id, senderType: SenderType.Agent, body: 'Elsewhere' },
      ],
    })

    const res = await get(`/api/tickets/${id}`, cookie)
    const { ticket: body } = (await res.json()) as TicketResponse
    expect(body.replies).toEqual([
      {
        id: expect.any(Number),
        senderType: SenderType.Agent,
        body: 'First',
        bodyHtml: null,
        createdAt: '2026-01-02T09:00:00.000Z',
      },
      {
        id: expect.any(Number),
        senderType: SenderType.Student,
        body: 'Second',
        bodyHtml: '<p>Second</p>',
        createdAt: '2026-01-02T10:00:00.000Z',
      },
      {
        id: expect.any(Number),
        senderType: SenderType.Agent,
        body: 'Third',
        bodyHtml: null,
        createdAt: '2026-01-02T11:00:00.000Z',
      },
    ])
  })

  test('a new ticket is a general question unless given a category', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()

    const res = await get(`/api/tickets/${id}`, cookie)
    const { ticket: body } = (await res.json()) as TicketResponse
    expect(body.category).toBe(TicketCategory.GeneralQuestion)
  })

  test('answers 404 for a missing ticket or an id that is not a number', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (const id of ['999', 'abc', '0', '-1', '1.5', '99999999999']) {
      const res = await get(`/api/tickets/${id}`, cookie)
      expect(res.status, id).toBe(404)
      expect(await res.json()).toEqual({ error: 'Ticket not found.' })
    }
  })
})

describe('PATCH /api/tickets/:id', () => {
  test('changes the status and category, and can clear the category', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()

    let res = await patch(`/api/tickets/${id}`, cookie, {
      status: TicketStatus.Resolved,
      category: TicketCategory.TechnicalQuestion,
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as TicketResponse).ticket).toMatchObject({
      status: TicketStatus.Resolved,
      category: TicketCategory.TechnicalQuestion,
    })

    res = await patch(`/api/tickets/${id}`, cookie, { category: null })
    expect(res.status).toBe(200)
    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.category).toBeNull()
    expect(saved.status).toBe(TicketStatus.Resolved)
  })

  test('records when a ticket is first resolved or closed, and clears it on reopening', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    const resolvedAt = async () =>
      (await testDb.ticket.findUniqueOrThrow({ where: { id } })).resolvedAt

    expect(await resolvedAt()).toBeNull()
    await patch(`/api/tickets/${id}`, cookie, { status: TicketStatus.Resolved })
    const first = await resolvedAt()
    expect(first).toBeInstanceOf(Date)

    // Closing a resolved ticket keeps the time it was resolved.
    await patch(`/api/tickets/${id}`, cookie, { status: TicketStatus.Closed })
    expect(await resolvedAt()).toEqual(first)

    await patch(`/api/tickets/${id}`, cookie, { status: TicketStatus.Open })
    expect(await resolvedAt()).toBeNull()

    // Closing an open ticket counts as resolving it.
    await patch(`/api/tickets/${id}`, cookie, { status: TicketStatus.Closed })
    expect(await resolvedAt()).toBeInstanceOf(Date)

    // Changes that leave the status alone keep it.
    const closed = await resolvedAt()
    await patch(`/api/tickets/${id}`, cookie, {
      category: TicketCategory.RefundRequest,
    })
    expect(await resolvedAt()).toEqual(closed)
  })

  test('nobody can assign a ticket to the AI agent', async () => {
    await ensureAiAgent(testDb)
    for (const role of [Role.Admin, Role.Agent]) {
      const { cookie } = await signedIn(`${role}-ai@example.com`, role)
      const { id } = await ticket()
      const res = await patch(`/api/tickets/${id}`, cookie, {
        assignedToId: AI_AGENT_ID,
      })
      expect(res.status).toBe(role === Role.Admin ? 400 : 403)
      expect(
        (await testDb.ticket.findUniqueOrThrow({ where: { id } })).assignedToId,
      ).toBeNull()
    }
  })

  test('an agent can take a ticket the AI agent holds', async () => {
    await ensureAiAgent(testDb)
    const agent = await signedIn('agent@example.com', Role.Agent, 'Ana')
    const { id } = await ticket({
      status: TicketStatus.Resolved,
      assignedToId: AI_AGENT_ID,
    })
    const res = await patch(`/api/tickets/${id}`, agent.cookie, {
      assignedToId: agent.id,
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as TicketResponse).ticket.assignedTo).toEqual({
      id: agent.id,
      name: 'Ana',
    })
  })

  test('reopening a ticket the AI resolved unassigns the AI agent', async () => {
    await ensureAiAgent(testDb)
    const admin = await signedIn('admin@example.com', Role.Admin)
    const agent = await signedIn('agent@example.com')
    const aiTicket = () =>
      ticket({ status: TicketStatus.Resolved, assignedToId: AI_AGENT_ID })
    const assignee = async (id: number) =>
      (await testDb.ticket.findUniqueOrThrow({ where: { id } })).assignedToId

    const reopened = await aiTicket()
    let res = await patch(`/api/tickets/${reopened.id}`, agent.cookie, {
      status: TicketStatus.Open,
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as TicketResponse).ticket.assignedTo).toBeNull()

    // Reopened and assigned in one change: the new assignee wins.
    const handedOn = await aiTicket()
    res = await patch(`/api/tickets/${handedOn.id}`, admin.cookie, {
      status: TicketStatus.Open,
      assignedToId: agent.id,
    })
    expect(res.status).toBe(200)
    expect(await assignee(handedOn.id)).toBe(agent.id)

    // Closing it keeps the AI agent.
    const closed = await aiTicket()
    await patch(`/api/tickets/${closed.id}`, agent.cookie, {
      status: TicketStatus.Closed,
    })
    expect(await assignee(closed.id)).toBe(AI_AGENT_ID)
  })

  test('an agent can take an unassigned ticket and give it back', async () => {
    const agent = await signedIn('agent@example.com', Role.Agent, 'Ana')
    const { id } = await ticket()

    let res = await patch(`/api/tickets/${id}`, agent.cookie, {
      assignedToId: agent.id,
    })
    expect(res.status).toBe(200)
    expect(((await res.json()) as TicketResponse).ticket.assignedTo).toEqual({
      id: agent.id,
      name: 'Ana',
    })

    res = await patch(`/api/tickets/${id}`, agent.cookie, {
      assignedToId: null,
    })
    expect(res.status).toBe(200)
    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.assignedToId).toBeNull()
  })

  test("an agent can't assign someone else or touch another agent's assignment", async () => {
    const agent = await signedIn('agent@example.com')
    const other = await signedIn('other@example.com')
    const unassigned = await ticket()
    const theirs = await ticket({ assignedToId: other.id })

    const attempts: [number, string | null][] = [
      [unassigned.id, other.id], // assign someone else
      [theirs.id, agent.id], // take another agent's ticket
      [theirs.id, null], // unassign another agent
    ]
    for (const [id, assignedToId] of attempts) {
      const res = await patch(`/api/tickets/${id}`, agent.cookie, {
        assignedToId,
      })
      expect(res.status).toBe(403)
      expect(((await res.json()) as ApiError).error).toBe(
        'You can only assign unassigned tickets to yourself.',
      )
    }
    expect(
      (await testDb.ticket.findUniqueOrThrow({ where: { id: unassigned.id } }))
        .assignedToId,
    ).toBeNull()
    expect(
      (await testDb.ticket.findUniqueOrThrow({ where: { id: theirs.id } }))
        .assignedToId,
    ).toBe(other.id)
  })

  test('a refused assignment changes nothing else in the same request', async () => {
    const agent = await signedIn('agent@example.com')
    const other = await signedIn('other@example.com')
    const { id } = await ticket({ assignedToId: other.id })

    const res = await patch(`/api/tickets/${id}`, agent.cookie, {
      status: TicketStatus.Closed,
      assignedToId: agent.id,
    })
    expect(res.status).toBe(403)
    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.status).toBe(TicketStatus.Open)
  })

  test("an agent may change the status of another agent's ticket", async () => {
    const agent = await signedIn('agent@example.com')
    const other = await signedIn('other@example.com')
    const { id } = await ticket({ assignedToId: other.id })

    const res = await patch(`/api/tickets/${id}`, agent.cookie, {
      status: TicketStatus.Resolved,
      // Sending the current assignee unchanged is not a reassignment.
      assignedToId: other.id,
    })
    expect(res.status).toBe(200)
  })

  test('the admin can assign any agent, reassign and unassign', async () => {
    const admin = await signedIn('admin@example.com', Role.Admin)
    const a = await signedIn('a@example.com')
    const b = await signedIn('b@example.com')
    const { id } = await ticket()

    for (const assignedToId of [a.id, b.id, null]) {
      const res = await patch(`/api/tickets/${id}`, admin.cookie, {
        assignedToId,
      })
      expect(res.status).toBe(200)
      const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
      expect(saved.assignedToId).toBe(assignedToId)
    }
  })

  test('the admin, a deleted or an unknown user cannot be assigned', async () => {
    const admin = await signedIn('admin@example.com', Role.Admin)
    const gone = await signedIn('gone@example.com')
    await deleteUser(auth, testDb, gone.id)
    const { id } = await ticket()

    for (const assignedToId of [admin.id, gone.id, 'no-such-user']) {
      const res = await patch(`/api/tickets/${id}`, admin.cookie, {
        assignedToId,
      })
      expect(res.status).toBe(400)
      expect(((await res.json()) as ApiError).error).toBe(
        'That user cannot be assigned tickets.',
      )
    }
    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.assignedToId).toBeNull()
  })

  test('answers 400 for an invalid or empty body', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    for (const body of [
      {},
      { status: 'pending' },
      // The AI's statuses can't be set by hand.
      { status: TicketStatus.New },
      { status: TicketStatus.Processing },
      { category: 'billing' },
      { assignedToId: '' },
      { assignedToId: 42 },
    ]) {
      const res = await patch(`/api/tickets/${id}`, cookie, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
    }
  })

  test('answers 404 for a missing ticket', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (const id of ['999', 'abc']) {
      const res = await patch(`/api/tickets/${id}`, cookie, {
        status: TicketStatus.Closed,
      })
      expect(res.status).toBe(404)
    }
  })
})

describe('deleting a user', () => {
  /** Who a ticket is assigned to now. */
  async function assignee(id: number) {
    return (await testDb.ticket.findUniqueOrThrow({ where: { id } }))
      .assignedToId
  }

  test("unassigns the deleted user's tickets that aren't closed", async () => {
    const admin = await signedIn('admin@example.com', Role.Admin)
    const gone = await signedIn('gone@example.com')
    const other = await signedIn('other@example.com')
    const open = await ticket({ assignedToId: gone.id })
    const resolved = await ticket({
      assignedToId: gone.id,
      status: TicketStatus.Resolved,
    })
    const closed = await ticket({
      assignedToId: gone.id,
      status: TicketStatus.Closed,
    })
    const theirs = await ticket({ assignedToId: other.id })

    const res = await fetch(`${baseUrl}/api/users/${gone.id}`, {
      method: 'DELETE',
      headers: { cookie: admin.cookie },
    })
    expect(res.status).toBe(204)

    expect(await assignee(open.id)).toBeNull()
    expect(await assignee(resolved.id)).toBeNull()
    expect(await assignee(closed.id)).toBe(gone.id)
    expect(await assignee(theirs.id)).toBe(other.id)
  })

  test('deleting again unassigns tickets an earlier delete missed', async () => {
    const gone = await signedIn('gone@example.com')
    await deleteUser(auth, testDb, gone.id)
    // As if the first delete had stopped before unassigning.
    const { id } = await ticket({ assignedToId: gone.id })

    expect(await deleteUser(auth, testDb, gone.id)).toEqual({
      ok: false,
      reason: 'not-found',
    })
    expect(await assignee(id)).toBeNull()
  })

  test("a refused delete (the admin) leaves the user's tickets assigned", async () => {
    const admin = await signedIn('admin@example.com', Role.Admin)
    const { id } = await ticket({ assignedToId: admin.id })

    expect(await deleteUser(auth, testDb, admin.id)).toEqual({
      ok: false,
      reason: 'admin',
    })
    expect(await assignee(id)).toBe(admin.id)
  })
})

describe('POST /api/tickets/:id/replies', () => {
  function post(path: string, cookie: string, body: unknown) {
    return fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  test('saves a trimmed agent reply and answers 201', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()

    const res = await post(`/api/tickets/${id}/replies`, cookie, {
      body: '  Hi Sam,\n\nTry again now.  ',
    })
    expect(res.status).toBe(201)
    const { reply } = (await res.json()) as CreateReplyResponse
    expect(reply).toEqual({
      id: expect.any(Number),
      senderType: SenderType.Agent,
      body: 'Hi Sam,\n\nTry again now.',
      bodyHtml: null,
      createdAt: expect.any(String),
    })

    const saved = await testDb.ticketReply.findMany({ where: { ticketId: id } })
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      id: reply.id,
      senderType: SenderType.Agent,
      body: 'Hi Sam,\n\nTry again now.',
      bodyHtml: null,
    })
  })

  test('a reply from the app is always an agent reply, whatever the body says', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()

    const res = await post(`/api/tickets/${id}/replies`, cookie, {
      body: 'Hello',
      senderType: SenderType.Student,
    })
    expect(res.status).toBe(201)
    const { reply } = (await res.json()) as CreateReplyResponse
    expect(reply.senderType).toBe(SenderType.Agent)
    const saved = await testDb.ticketReply.findFirstOrThrow()
    expect(saved.senderType).toBe(SenderType.Agent)
  })

  test('agents and the admin may reply to any ticket, assigned or not', async () => {
    const bo = await signedIn('bo@example.com')
    const cy = await signedIn('cy@example.com')
    const ada = await signedIn('ada@example.com', Role.Admin)
    const { id } = await ticket({ assignedToId: cy.id })

    for (const { cookie } of [bo, cy, ada]) {
      const res = await post(`/api/tickets/${id}/replies`, cookie, {
        body: 'Hello',
      })
      expect(res.status).toBe(201)
    }
    expect(await testDb.ticketReply.count({ where: { ticketId: id } })).toBe(3)
  })

  test('marks the ticket as updated, without changing its status', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id, updatedAt } = await ticket({ status: TicketStatus.Resolved })

    await post(`/api/tickets/${id}/replies`, cookie, { body: 'Hello' })

    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime())
    expect(saved.status).toBe(TicketStatus.Resolved)
  })

  test('answers 400 for an empty, blank, too long or missing body', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    for (const [body, error] of [
      [{ body: '' }, 'Write a reply.'],
      [{ body: ' \n\t ' }, 'Write a reply.'],
      [
        { body: 'x'.repeat(REPLY_MAX_LENGTH + 1) },
        `Reply must be at most ${REPLY_MAX_LENGTH} characters.`,
      ],
      [{}, undefined],
      [{ body: 42 }, undefined],
    ] as const) {
      const res = await post(`/api/tickets/${id}/replies`, cookie, body)
      expect(res.status, JSON.stringify(body).slice(0, 40)).toBe(400)
      if (error) expect(((await res.json()) as ApiError).error).toBe(error)
    }
    expect(await testDb.ticketReply.count()).toBe(0)
  })

  test('accepts a reply of exactly the maximum length', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    const res = await post(`/api/tickets/${id}/replies`, cookie, {
      body: 'x'.repeat(REPLY_MAX_LENGTH),
    })
    expect(res.status).toBe(201)
  })

  test('answers 404 for a missing ticket or an id that is not a number', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (const id of ['999', 'abc', '0']) {
      const res = await post(`/api/tickets/${id}/replies`, cookie, {
        body: 'Hello',
      })
      expect(res.status, id).toBe(404)
      expect(await res.json()).toEqual({ error: 'Ticket not found.' })
    }
    expect(await testDb.ticketReply.count()).toBe(0)
  })
})

describe('POST /api/tickets/:id/replies/polish', () => {
  function polish(id: number | string, cookie: string, body: unknown) {
    return fetch(`${baseUrl}/api/tickets/${id}/replies/polish`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  test("answers the polished draft, given the trimmed draft, the ticket's context and the agent's name, and saves nothing", async () => {
    const { cookie } = await signedIn(
      'agent@example.com',
      Role.Agent,
      'Bo Agent',
    )
    const { id, updatedAt } = await ticket({
      subject: 'Cannot log in',
      senderName: 'Lena Park',
      body: 'My password does not work.',
    })

    const res = await polish(id, cookie, { body: '  i reset it, try now  ' })
    expect(res.status).toBe(200)
    expect((await res.json()) as PolishReplyResponse).toEqual({
      body: 'Polished: i reset it, try now',
    })
    expect(polishCalls).toEqual([
      {
        draft: 'i reset it, try now',
        context: {
          subject: 'Cannot log in',
          senderName: 'Lena Park',
          message: 'My password does not work.',
          agentName: 'Bo Agent',
        },
      },
    ])
    expect(await testDb.ticketReply.count()).toBe(0)
    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.updatedAt).toEqual(updatedAt)
  })

  test('agents and the admin may polish on any ticket', async () => {
    const bo = await signedIn('bo@example.com')
    const ada = await signedIn('ada@example.com', Role.Admin)
    const { id } = await ticket({ assignedToId: ada.id })
    for (const { cookie } of [bo, ada]) {
      expect((await polish(id, cookie, { body: 'Hello' })).status).toBe(200)
    }
  })

  test('signs with the name of whoever polishes: the admin too', async () => {
    const { cookie } = await signedIn(
      'ada@example.com',
      Role.Admin,
      'Ada Admin',
    )
    const { id } = await ticket()

    await polish(id, cookie, { body: 'Hello' })
    expect(polishCalls.map((call) => call.context.agentName)).toEqual([
      'Ada Admin',
    ])
  })

  test('may polish on a closed ticket', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket({ status: TicketStatus.Closed })
    expect((await polish(id, cookie, { body: 'Hello' })).status).toBe(200)
  })

  test("trims the AI's answer", async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    polisher = async () => '\n  Hi there.  \n'

    const res = await polish(id, cookie, { body: 'Hello' })
    expect((await res.json()) as PolishReplyResponse).toEqual({
      body: 'Hi there.',
    })
  })

  test('answers 400 for an invalid draft without calling the AI', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    for (const [body, error] of [
      [{ body: ' ' }, 'Write a reply.'],
      [
        { body: 'x'.repeat(REPLY_MAX_LENGTH + 1) },
        `Reply must be at most ${REPLY_MAX_LENGTH} characters.`,
      ],
      [{}, undefined],
    ] as const) {
      const res = await polish(id, cookie, body)
      expect(res.status).toBe(400)
      if (error) expect(((await res.json()) as ApiError).error).toBe(error)
    }
    expect(polishCalls).toHaveLength(0)
  })

  test('answers 404 for a missing ticket or a malformed id without calling the AI', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (const id of ['999', 'abc', '0']) {
      const res = await polish(id, cookie, { body: 'Hello' })
      expect(res.status, id).toBe(404)
      expect(await res.json()).toEqual({ error: 'Ticket not found.' })
    }
    expect(polishCalls).toHaveLength(0)
  })

  test('answers 502 when the AI fails, without its details', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    polisher = async () => {
      throw new Error('secret upstream detail')
    }
    const error = console.error
    console.error = () => {}
    try {
      const res = await polish(id, cookie, { body: 'Hello' })
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: POLISH_FAILED })
    } finally {
      console.error = error
    }
  })

  test('answers 502 when the AI answers nothing or more than a reply may hold', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    for (const answer of ['  ', 'x'.repeat(REPLY_MAX_LENGTH + 1)]) {
      polisher = async () => answer
      const res = await polish(id, cookie, { body: 'Hello' })
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: POLISH_FAILED })
    }
  })

  test('answers 503 when no AI is configured', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    const noAi = await new Promise<Server>((resolve) => {
      const s = createApp({
        checkDatabase: async () => {},
        auth,
        db: testDb,
      }).listen(0, () => resolve(s))
    })
    try {
      const port = (noAi.address() as AddressInfo).port
      const res = await fetch(
        `http://127.0.0.1:${port}/api/tickets/${id}/replies/polish`,
        {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ body: 'Hello' }),
        },
      )
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: POLISH_UNAVAILABLE })
    } finally {
      noAi.close()
    }
  })
})

describe('POST /api/tickets/:id/summary', () => {
  function summarize(id: number | string, cookie: string) {
    return fetch(`${baseUrl}/api/tickets/${id}/summary`, {
      method: 'POST',
      headers: { cookie },
    })
  }

  test('answers the summary of the ticket with its replies, and saves nothing', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id, updatedAt } = await ticket({
      subject: 'Cannot log in',
      body: 'My password does not work.',
    })
    await testDb.ticketReply.create({
      data: { ticketId: id, senderType: SenderType.Agent, body: 'Reset it.' },
    })
    await testDb.ticketReply.create({
      data: { ticketId: id, senderType: SenderType.Student, body: 'Works!' },
    })

    const res = await summarize(id, cookie)
    expect(res.status).toBe(200)
    expect((await res.json()) as TicketSummaryResponse).toEqual({
      summary: 'Summary of Cannot log in',
    })
    expect(summaryCalls).toHaveLength(1)
    expect(summaryCalls[0]).toMatchObject({
      id,
      subject: 'Cannot log in',
      body: 'My password does not work.',
      replies: [
        { senderType: SenderType.Agent, body: 'Reset it.' },
        { senderType: SenderType.Student, body: 'Works!' },
      ],
    })
    const saved = await testDb.ticket.findUniqueOrThrow({ where: { id } })
    expect(saved.updatedAt).toEqual(updatedAt)
    expect(await testDb.ticketReply.count()).toBe(2)
  })

  test('makes a new summary on every request', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    let n = 0
    summarizer = async () => `Summary ${++n}`

    for (const expected of ['Summary 1', 'Summary 2']) {
      const res = await summarize(id, cookie)
      expect(((await res.json()) as TicketSummaryResponse).summary).toBe(
        expected,
      )
    }
    expect(summaryCalls).toHaveLength(2)
  })

  test('agents and the admin may summarize any ticket, closed ones too', async () => {
    const bo = await signedIn('bo@example.com')
    const ada = await signedIn('ada@example.com', Role.Admin)
    const { id } = await ticket({
      assignedToId: ada.id,
      status: TicketStatus.Closed,
    })
    for (const { cookie } of [bo, ada]) {
      expect((await summarize(id, cookie)).status).toBe(200)
    }
  })

  test("trims the AI's answer", async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    summarizer = async () => '\n  The student cannot log in.  \n'

    const res = await summarize(id, cookie)
    expect((await res.json()) as TicketSummaryResponse).toEqual({
      summary: 'The student cannot log in.',
    })
  })

  test('answers 404 for a missing ticket or a malformed id without calling the AI', async () => {
    const { cookie } = await signedIn('agent@example.com')
    for (const id of ['999', 'abc', '0']) {
      const res = await summarize(id, cookie)
      expect(res.status, id).toBe(404)
      expect(await res.json()).toEqual({ error: 'Ticket not found.' })
    }
    expect(summaryCalls).toHaveLength(0)
  })

  test('answers 502 when the AI fails, without its details', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    summarizer = async () => {
      throw new Error('secret upstream detail')
    }
    const error = console.error
    console.error = () => {}
    try {
      const res = await summarize(id, cookie)
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: SUMMARY_FAILED })
    } finally {
      console.error = error
    }
  })

  test('answers 502 when the AI answers nothing or more than a summary may hold', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    for (const answer of [' \n ', 'x'.repeat(SUMMARY_MAX_LENGTH + 1)]) {
      summarizer = async () => answer
      const res = await summarize(id, cookie)
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: SUMMARY_FAILED })
    }
  })

  test('answers 503 when no AI is configured', async () => {
    const { cookie } = await signedIn('agent@example.com')
    const { id } = await ticket()
    const noAi = await new Promise<Server>((resolve) => {
      const s = createApp({
        checkDatabase: async () => {},
        auth,
        db: testDb,
      }).listen(0, () => resolve(s))
    })
    try {
      const port = (noAi.address() as AddressInfo).port
      const res = await fetch(
        `http://127.0.0.1:${port}/api/tickets/${id}/summary`,
        { method: 'POST', headers: { cookie } },
      )
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: SUMMARY_UNAVAILABLE })
    } finally {
      noAi.close()
    }
  })
})
