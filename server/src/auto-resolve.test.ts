// autoResolveTicket() and openTicket() (the background auto-resolve job)
// against the server-test database. pg-boss itself is not started here.
import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { AI_AGENT_ID, SenderType, TicketStatus } from '@helpdesk/shared'
import type { ResolveInput, TicketResolver } from './ai.ts'
import { ensureAiAgent } from './ai-agent.ts'
import {
  AI_STATUS_MAX_AGE_MS,
  autoResolveTicket,
  openStaleTickets,
  openTicket,
} from './auto-resolve.ts'
import { resetTestDb, testDb } from './test/db.ts'
import { createTicketFromEmail } from './tickets.ts'

const email = {
  from: 'sam@uni.example',
  fromName: 'Sam',
  subject: 'Forgot my password',
  body: 'How do I reset it?',
}

/** A resolver that answers `reply` and records what it was given. */
function stubResolver(reply: string | null) {
  const calls: ResolveInput[] = []
  const resolve: TicketResolver = async (input) => {
    calls.push(input)
    return reply
  }
  return { resolve, calls }
}

/** A ticket waiting for the AI, assigned to the AI agent (as the webhook does). */
const newTicket = () =>
  createTicketFromEmail(testDb, email, {
    status: TicketStatus.New,
    assignedToId: AI_AGENT_ID,
  })

const saved = (id: number) =>
  testDb.ticket.findUniqueOrThrow({ where: { id }, include: { replies: true } })

const statusOf = async (id: number) => (await saved(id)).status

beforeEach(async () => {
  await resetTestDb()
  await ensureAiAgent(testDb)
})
afterAll(() => testDb.$disconnect())

describe('autoResolveTicket', () => {
  test('saves the AI reply and moves the ticket from new to resolved', async () => {
    const id = await newTicket()
    expect(await statusOf(id)).toBe(TicketStatus.New)
    const { resolve, calls } = stubResolver('Click Forgot Password.')

    expect(await autoResolveTicket(testDb, resolve, id)).toBe('resolved')
    expect(calls).toEqual([
      {
        subject: 'Forgot my password',
        body: 'How do I reset it?',
        senderName: 'Sam',
      },
    ])
    const ticket = await saved(id)
    expect(ticket.status).toBe(TicketStatus.Resolved)
    // The AI resolved it: it stays the AI agent's.
    expect(ticket.assignedToId).toBe(AI_AGENT_ID)
    // For the dashboard's resolution time.
    expect(ticket.resolvedAt).toBeInstanceOf(Date)
    expect(ticket.replies).toEqual([
      expect.objectContaining({
        senderType: SenderType.Ai,
        body: 'Click Forgot Password.',
        bodyHtml: null,
      }),
    ])
  })

  test('marks the ticket processing while the AI answers', async () => {
    const id = await newTicket()
    let during: string | undefined
    const resolve: TicketResolver = async () => {
      during = await statusOf(id)
      return null
    }

    await autoResolveTicket(testDb, resolve, id)
    expect(during).toBe(TicketStatus.Processing)
  })

  test('opens the ticket for an agent when the AI cannot answer it', async () => {
    const id = await newTicket()
    const { resolve } = stubResolver(null)

    expect(await autoResolveTicket(testDb, resolve, id)).toBe('escalated')
    const ticket = await saved(id)
    expect(ticket.status).toBe(TicketStatus.Open)
    // Handed to the agents: no longer the AI agent's.
    expect(ticket.assignedToId).toBeNull()
    expect(ticket.resolvedAt).toBeNull()
    expect(ticket.replies).toHaveLength(0)
  })

  test('opens the ticket without an AI reply if an agent replied meanwhile', async () => {
    const id = await newTicket()
    const resolve: TicketResolver = async () => {
      await testDb.ticketReply.create({
        data: { ticketId: id, senderType: SenderType.Agent, body: 'On it.' },
      })
      return 'Click Forgot Password.'
    }

    expect(await autoResolveTicket(testDb, resolve, id)).toBe('escalated')
    const ticket = await saved(id)
    expect(ticket.status).toBe(TicketStatus.Open)
    expect(ticket.replies.map((r) => r.senderType)).toEqual([SenderType.Agent])
  })

  test('keeps a status an agent set meanwhile, without an AI reply', async () => {
    const id = await newTicket()
    const resolve: TicketResolver = async () => {
      await testDb.ticket.update({
        where: { id },
        data: { status: TicketStatus.Closed },
      })
      return 'Click Forgot Password.'
    }

    expect(await autoResolveTicket(testDb, resolve, id)).toBe('skipped')
    const ticket = await saved(id)
    expect(ticket.status).toBe(TicketStatus.Closed)
    expect(ticket.replies).toHaveLength(0)
  })

  test('does nothing, without calling the AI, for a ticket the AI does not have', async () => {
    const id = await createTicketFromEmail(testDb, email)
    const { resolve, calls } = stubResolver('Click Forgot Password.')

    expect(await autoResolveTicket(testDb, resolve, id)).toBe('skipped')
    expect(await autoResolveTicket(testDb, resolve, 999)).toBe('skipped')
    expect(calls).toHaveLength(0)
    expect(await statusOf(id)).toBe(TicketStatus.Open)
  })

  test('rejects when the AI fails, so the job is retried, which picks the ticket up again', async () => {
    const id = await newTicket()
    const failing: TicketResolver = async () => {
      throw new Error('model down')
    }

    await expect(autoResolveTicket(testDb, failing, id)).rejects.toThrow(
      'model down',
    )
    expect(await statusOf(id)).toBe(TicketStatus.Processing)

    const { resolve } = stubResolver('Click Forgot Password.')
    expect(await autoResolveTicket(testDb, resolve, id)).toBe('resolved')
  })
})

describe('openTicket', () => {
  test('opens a new or processing ticket without an AI reply', async () => {
    const id = await newTicket()
    await openTicket(testDb, id)
    const ticket = await saved(id)
    expect(ticket.status).toBe(TicketStatus.Open)
    expect(ticket.assignedToId).toBeNull()
    expect(ticket.replies).toHaveLength(0)

    await testDb.ticket.update({
      where: { id },
      data: { status: TicketStatus.Processing, assignedToId: AI_AGENT_ID },
    })
    await openTicket(testDb, id)
    expect(await saved(id)).toMatchObject({
      status: TicketStatus.Open,
      assignedToId: null,
    })
  })

  test('leaves a status an agent set', async () => {
    const id = await newTicket()
    await testDb.ticket.update({
      where: { id },
      data: { status: TicketStatus.Resolved },
    })
    await openTicket(testDb, id)
    expect(await statusOf(id)).toBe(TicketStatus.Resolved)
  })
})

describe('openStaleTickets', () => {
  test('opens only tickets the AI has had for too long', async () => {
    const now = new Date()
    const old = new Date(now.getTime() - AI_STATUS_MAX_AGE_MS - 60_000)
    const make = (status: TicketStatus, createdAt: Date) =>
      testDb.ticket.create({
        data: {
          subject: `${status} ${createdAt.toISOString()}`,
          body: 'Hi',
          senderEmail: 'sam@uni.example',
          senderName: 'Sam',
          status,
          createdAt,
          assignedToId: AI_AGENT_ID,
        },
      })
    const staleNew = await make(TicketStatus.New, old)
    const staleProcessing = await make(TicketStatus.Processing, old)
    const fresh = await make(TicketStatus.Processing, now)
    const oldResolved = await make(TicketStatus.Resolved, old)

    expect(await openStaleTickets(testDb, now)).toBe(2)
    expect(await statusOf(staleNew.id)).toBe(TicketStatus.Open)
    expect(await statusOf(staleProcessing.id)).toBe(TicketStatus.Open)
    expect(await statusOf(fresh.id)).toBe(TicketStatus.Processing)
    expect(await statusOf(oldResolved.id)).toBe(TicketStatus.Resolved)
    // Opened ones leave the AI agent; the others stay with it.
    const assignee = async (id: number) => (await saved(id)).assignedToId
    expect(await assignee(staleNew.id)).toBeNull()
    expect(await assignee(staleProcessing.id)).toBeNull()
    expect(await assignee(fresh.id)).toBe(AI_AGENT_ID)
    expect(await assignee(oldResolved.id)).toBe(AI_AGENT_ID)
  })

  test('a job that finishes after its ticket was opened leaves it to the agents', async () => {
    const id = await newTicket()
    const resolve: TicketResolver = async () => {
      await openStaleTickets(
        testDb,
        new Date(Date.now() + AI_STATUS_MAX_AGE_MS + 60_000),
      )
      return 'Click Forgot Password.'
    }

    expect(await autoResolveTicket(testDb, resolve, id)).toBe('skipped')
    const ticket = await saved(id)
    expect(ticket.status).toBe(TicketStatus.Open)
    expect(ticket.replies).toHaveLength(0)
  })
})
