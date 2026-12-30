// GET /api/dashboard against the server-test database (emptied before each
// test), so the counts and the average run the real SQL.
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
  DASHBOARD_DAYS,
  Role,
  SenderType,
  TicketStatus,
} from '@helpdesk/shared'
import type { DashboardResponse } from '@helpdesk/shared'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import { getDashboardStats } from './dashboard.ts'
import type { Prisma } from './generated/prisma/client.ts'
import { resetTestDb, testDb } from './test/db.ts'
import { createCredentialUser } from './users.ts'

const auth = createAuth({
  database: prismaAdapter(testDb, { provider: 'postgresql' }),
  secret: 'test-secret-that-is-at-least-32-characters-long',
  baseURL: 'http://127.0.0.1',
  rateLimit: false,
})

const password = 'a-long-password'
const HOUR = 60 * 60_000

let server: Server
let baseUrl: string

beforeEach(async () => {
  await resetTestDb()
  server = await new Promise<Server>((resolve) => {
    const s = createApp({
      checkDatabase: async () => {},
      auth,
      db: testDb,
    }).listen(0, () => resolve(s))
  })
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(() => server.close())
afterAll(() => testDb.$disconnect())

/** Creates a user and signs them in; returns their session cookie. */
async function signedIn(email: string, role: Role = Role.Agent) {
  await createCredentialUser(auth, { email, password, name: email, role })
  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  expect(res.status).toBe(200)
  return res.headers.get('set-cookie')!.split(';')[0]!
}

const start = new Date(Date.UTC(2026, 0, 1))
let created = 0

/** Inserts a ticket created at `start`, with the given replies. */
async function ticket(
  data: Partial<Prisma.TicketUncheckedCreateInput> = {},
  replies: SenderType[] = [],
) {
  created++
  return testDb.ticket.create({
    data: {
      subject: `Ticket ${created}`,
      body: 'Body',
      senderEmail: `student${created}@uni.example`,
      senderName: `Student ${created}`,
      createdAt: start,
      ...data,
      replies: {
        create: replies.map((senderType) => ({ senderType, body: 'Reply' })),
      },
    },
  })
}

/** `hours` after `start`. */
const after = (hours: number) => new Date(start.getTime() + hours * HOUR)

async function dashboard(cookie: string) {
  const res = await fetch(`${baseUrl}/api/dashboard`, { headers: { cookie } })
  expect(res.status).toBe(200)
  return (await res.json()) as DashboardResponse
}

describe('GET /api/dashboard', () => {
  test('answers 401 without a session', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard`)
    expect(res.status).toBe(401)
  })

  test('without tickets: zeros, and no percentage or average', async () => {
    const cookie = await signedIn('agent@example.com')
    expect(await dashboard(cookie)).toMatchObject({
      totalTickets: 0,
      openTickets: 0,
      aiResolvedTickets: 0,
      aiResolvedPercent: null,
      averageResolutionMs: null,
    })
  })

  test('counts tickets, AI resolutions and the average resolution time', async () => {
    // Open, and two the AI still has: all in the total, one open.
    await ticket({ status: TicketStatus.Open })
    await ticket({ status: TicketStatus.New })
    await ticket({ status: TicketStatus.Processing })
    // Resolved by the AI in 1 hour; closed afterwards, still the AI's.
    await ticket({ status: TicketStatus.Resolved, resolvedAt: after(1) }, [
      SenderType.Ai,
    ])
    await ticket({ status: TicketStatus.Closed, resolvedAt: after(1) }, [
      SenderType.Ai,
      SenderType.Student,
    ])
    // AI answered, but an agent had to reply too: the agent's, in 4 hours.
    await ticket({ status: TicketStatus.Resolved, resolvedAt: after(4) }, [
      SenderType.Ai,
      SenderType.Student,
      SenderType.Agent,
    ])
    // An AI reply on a ticket that was reopened: not resolved.
    await ticket({ status: TicketStatus.Open }, [
      SenderType.Ai,
      SenderType.Student,
    ])
    // Resolved by an agent in 2 hours.
    await ticket({ status: TicketStatus.Resolved, resolvedAt: after(2) }, [
      SenderType.Agent,
    ])

    for (const role of [Role.Agent, Role.Admin]) {
      const cookie = await signedIn(`${role}@example.com`, role)
      expect(await dashboard(cookie)).toMatchObject({
        totalTickets: 8,
        openTickets: 2,
        aiResolvedTickets: 2,
        aiResolvedPercent: 25,
        // (1 + 1 + 4 + 2) / 4 hours
        averageResolutionMs: 2 * HOUR,
      })
    }
  })

  test('ticketsPerDay: the last 30 days, ending today in the given time zone', async () => {
    const cookie = await signedIn('agent@example.com')
    await ticket({ createdAt: new Date() })
    const timeZone = 'Pacific/Kiritimati' // UTC+14: often a day ahead of UTC

    const res = await fetch(
      `${baseUrl}/api/dashboard?timeZone=${encodeURIComponent(timeZone)}`,
      { headers: { cookie } },
    )
    expect(res.status).toBe(200)
    const { ticketsPerDay } = (await res.json()) as DashboardResponse
    expect(ticketsPerDay).toHaveLength(DASHBOARD_DAYS)
    // en-CA formats dates as YYYY-MM-DD.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(
      new Date(),
    )
    expect(ticketsPerDay.at(-1)).toEqual({ date: today, count: 1 })
    expect(ticketsPerDay.slice(0, -1).every((day) => day.count === 0)).toBe(
      true,
    )
  })

  test('answers 400 for an unknown time zone or a bare offset', async () => {
    const cookie = await signedIn('agent@example.com')
    for (const timeZone of ['Mars/Olympus_Mons', '+05:00', "UTC'; --"]) {
      const res = await fetch(
        `${baseUrl}/api/dashboard?timeZone=${encodeURIComponent(timeZone)}`,
        { headers: { cookie } },
      )
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'Unknown time zone.' })
    }
  })
})

describe('getDashboardStats: ticketsPerDay', () => {
  // DST began in New York on 8 March 2026: UTC-4 from then.
  const now = new Date('2026-03-10T12:00:00Z')

  /** The counts by date, leaving out empty days. */
  async function counts(timeZone: string) {
    const { ticketsPerDay } = await getDashboardStats(testDb, { timeZone }, now)
    expect(ticketsPerDay).toHaveLength(DASHBOARD_DAYS)
    // Consecutive days, oldest first.
    expect(ticketsPerDay[0]!.date).toBe('2026-02-09')
    expect(ticketsPerDay.at(-1)!.date).toBe('2026-03-10')
    return Object.fromEntries(
      ticketsPerDay.filter((d) => d.count > 0).map((d) => [d.date, d.count]),
    )
  }

  test('counts each ticket on the day it arrived, where the viewer is', async () => {
    await ticket({ createdAt: new Date('2026-02-08T12:00:00Z') }) // too old
    await ticket({ createdAt: new Date('2026-02-09T12:00:00Z') }) // first day
    await ticket({ createdAt: new Date('2026-03-01T09:00:00Z') })
    await ticket({ createdAt: new Date('2026-03-01T15:00:00Z') })
    // 20:30 on 9 March in New York.
    await ticket({ createdAt: new Date('2026-03-10T00:30:00Z') })
    await ticket({ createdAt: new Date('2026-03-10T11:00:00Z') })
    await ticket({ createdAt: new Date('2026-03-11T12:00:00Z') }) // future

    expect(await counts('UTC')).toEqual({
      '2026-02-09': 1,
      '2026-03-01': 2,
      '2026-03-10': 2,
    })
    expect(await counts('America/New_York')).toEqual({
      '2026-02-09': 1,
      '2026-03-01': 2,
      '2026-03-09': 1,
      '2026-03-10': 1,
    })
  })
})
