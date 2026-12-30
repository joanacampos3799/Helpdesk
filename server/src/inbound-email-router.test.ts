// POST /api/inbound-email (webhook) against the server-test database.
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import {
  AI_AGENT_ID,
  EMAIL_HTML_MAX_LENGTH,
  Role,
  TicketCategory,
  TicketStatus,
} from '@helpdesk/shared'
import type { ApiError, InboundEmailResponse } from '@helpdesk/shared'
import { ensureAiAgent } from './ai-agent.ts'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import type { QueueTicketAutoResolve } from './auto-resolve.ts'
import type { QueueTicketClassification } from './classification.ts'
import { createRequireWebhookSecret } from './require-webhook-secret.ts'
import { resetTestDb, testDb } from './test/db.ts'
import { createCredentialUser } from './users.ts'

const auth = createAuth({
  database: prismaAdapter(testDb, { provider: 'postgresql' }),
  secret: 'test-secret-that-is-at-least-32-characters-long',
  baseURL: 'http://127.0.0.1',
  rateLimit: false,
})

const secret = 'webhook-secret-that-is-at-least-32-characters'

const email = {
  from: 'Sam.Student@Uni.Example',
  fromName: 'Sam Student',
  subject: 'Cannot log in',
  body: 'Hi,\n\nI cannot log in.',
  bodyHtml: '<p>Hi,</p><p>I cannot log in.</p>',
}

const servers: Server[] = []

/**
 * Starts the app and returns its base URL; `null`: no webhook secret set.
 * `queueClassification` / `queueAutoResolve`: the background AI queues
 * (unset: none).
 */
async function start(
  webhookSecret: string | null = secret,
  queueClassification?: QueueTicketClassification,
  queueAutoResolve?: QueueTicketAutoResolve,
) {
  const server = await new Promise<Server>((resolve) => {
    const s = createApp({
      checkDatabase: async () => {},
      auth,
      db: testDb,
      webhookSecret: webhookSecret ?? undefined,
      queueClassification,
      queueAutoResolve,
    }).listen(0, () => resolve(s))
  })
  servers.push(server)
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

function post(
  baseUrl: string,
  body: unknown,
  headers: Record<string, string> = { 'x-webhook-secret': secret },
) {
  return fetch(`${baseUrl}/api/inbound-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeEach(() => resetTestDb())
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})
afterAll(() => testDb.$disconnect())

describe('POST /api/inbound-email', () => {
  test('creates an open, unassigned general question from the email', async () => {
    const baseUrl = await start()
    const res = await post(baseUrl, email)
    expect(res.status).toBe(201)
    const { ticket } = (await res.json()) as InboundEmailResponse

    const saved = await testDb.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
    })
    expect(saved).toMatchObject({
      subject: 'Cannot log in',
      senderEmail: 'sam.student@uni.example',
      senderName: 'Sam Student',
      body: 'Hi,\n\nI cannot log in.',
      bodyHtml: '<p>Hi,</p><p>I cannot log in.</p>',
      status: TicketStatus.Open,
      category: TicketCategory.GeneralQuestion,
      assignedToId: null,
    })
  })

  test('without a name or HTML, uses the address as the name', async () => {
    const baseUrl = await start()
    const res = await post(baseUrl, {
      from: 'sam@uni.example',
      subject: 'Hi',
      body: 'Hello',
    })
    expect(res.status).toBe(201)
    const saved = await testDb.ticket.findFirstOrThrow()
    expect(saved.senderName).toBe('sam@uni.example')
    expect(saved.bodyHtml).toBeNull()
  })

  test('with a classification queue, creates the ticket uncategorized and queues it', async () => {
    const queued: number[] = []
    const baseUrl = await start(secret, async (id) => {
      queued.push(id)
    })
    const res = await post(baseUrl, email)
    expect(res.status).toBe(201)
    const { ticket } = (await res.json()) as InboundEmailResponse

    expect(queued).toEqual([ticket.id])
    const saved = await testDb.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
    })
    expect(saved.category).toBeNull()
  })

  test('answers 201 and keeps the ticket when queueing fails', async () => {
    const error = spyOn(console, 'error').mockImplementation(() => {})
    try {
      const baseUrl = await start(secret, async () => {
        throw new Error('queue down')
      })
      const res = await post(baseUrl, email)
      expect(res.status).toBe(201)
      expect(await testDb.ticket.count()).toBe(1)
      expect(error).toHaveBeenCalled()
    } finally {
      error.mockRestore()
    }
  })

  test('without an auto-resolve queue, the ticket starts open and unassigned', async () => {
    await ensureAiAgent(testDb)
    const baseUrl = await start()
    await post(baseUrl, email)
    expect(await testDb.ticket.findFirstOrThrow()).toMatchObject({
      status: TicketStatus.Open,
      assignedToId: null,
    })
  })

  test('with an auto-resolve queue, the ticket starts new, assigned to the AI agent, and is queued', async () => {
    await ensureAiAgent(testDb)
    const queued: number[] = []
    const baseUrl = await start(secret, undefined, async (id) => {
      queued.push(id)
    })
    const res = await post(baseUrl, email)
    expect(res.status).toBe(201)
    const { ticket } = (await res.json()) as InboundEmailResponse

    expect(queued).toEqual([ticket.id])
    const saved = await testDb.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
    })
    expect(saved.status).toBe(TicketStatus.New)
    expect(saved.assignedToId).toBe(AI_AGENT_ID)
  })

  test('without a seeded (or with a deleted) AI agent, the ticket the AI works on is unassigned', async () => {
    const baseUrl = await start(secret, undefined, async () => {})
    await post(baseUrl, email)
    expect((await testDb.ticket.findFirstOrThrow()).assignedToId).toBeNull()

    await ensureAiAgent(testDb)
    await testDb.user.update({
      where: { id: AI_AGENT_ID },
      data: { deletedAt: new Date() },
    })
    await testDb.ticket.deleteMany()
    await post(baseUrl, email)
    expect((await testDb.ticket.findFirstOrThrow()).assignedToId).toBeNull()
  })

  test('opens and unassigns the ticket when it cannot be queued for auto-resolve', async () => {
    await ensureAiAgent(testDb)
    const error = spyOn(console, 'error').mockImplementation(() => {})
    try {
      const baseUrl = await start(secret, undefined, async () => {
        throw new Error('queue down')
      })
      const res = await post(baseUrl, email)
      expect(res.status).toBe(201)
      const saved = await testDb.ticket.findFirstOrThrow()
      expect(saved.status).toBe(TicketStatus.Open)
      expect(saved.assignedToId).toBeNull()
      expect(error).toHaveBeenCalled()
    } finally {
      error.mockRestore()
    }
  })

  test('answers 401 without the right secret and creates nothing', async () => {
    const baseUrl = await start()
    const attempts: Record<string, string>[] = [
      {},
      { 'x-webhook-secret': '' },
      { 'x-webhook-secret': 'wrong' },
      { 'x-webhook-secret': `${secret}x` },
      { authorization: `Bearer ${secret}` },
    ]
    for (const headers of attempts) {
      const res = await post(baseUrl, email, headers)
      expect(res.status).toBe(401)
      expect((await res.json()) as ApiError).toEqual({
        error: 'Invalid webhook secret.',
      })
    }
    expect(await testDb.ticket.count()).toBe(0)
  })

  test('checks the secret before the body: a wrong secret with an invalid body gets 401', async () => {
    const baseUrl = await start()
    for (const body of [{ ...email, subject: '' }, '{"not json']) {
      const res = await post(baseUrl, body, { 'x-webhook-secret': 'wrong' })
      expect(res.status).toBe(401)
    }
  })

  test('a signed-in session is not enough', async () => {
    const baseUrl = await start()
    await createCredentialUser(auth, {
      email: 'admin@example.com',
      password: 'a-long-password',
      name: 'Admin',
      role: Role.Admin,
    })
    const signIn = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'a-long-password',
      }),
    })
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0]!

    const res = await post(baseUrl, email, { cookie })
    expect(res.status).toBe(401)
    expect(await testDb.ticket.count()).toBe(0)
  })

  test('answers 503 when no secret is configured', async () => {
    const baseUrl = await start(null)
    const res = await post(baseUrl, email)
    expect(res.status).toBe(503)
    expect(await testDb.ticket.count()).toBe(0)
  })

  test('answers 400 with the first validation message', async () => {
    const baseUrl = await start()
    const res = await post(baseUrl, { ...email, subject: '  ' })
    expect(res.status).toBe(400)
    expect((await res.json()) as ApiError).toEqual({
      error: 'Subject is required.',
    })
    expect(await testDb.ticket.count()).toBe(0)
  })

  test('answers 400 for a body that is not JSON', async () => {
    const baseUrl = await start()
    const res = await post(baseUrl, '{not json')
    expect(res.status).toBe(400)
    expect((await res.json()) as ApiError).toEqual({ error: 'Invalid JSON.' })
  })

  test('answers 400 for an HTML body over the maximum length', async () => {
    const baseUrl = await start()
    const res = await post(baseUrl, {
      ...email,
      bodyHtml: 'x'.repeat(EMAIL_HTML_MAX_LENGTH + 1),
    })
    expect(res.status).toBe(400)
    expect((await res.json()) as ApiError).toEqual({
      error: `HTML body must be at most ${EMAIL_HTML_MAX_LENGTH} characters.`,
    })
    expect(await testDb.ticket.count()).toBe(0)
  })

  test('accepts emails over 100kb and refuses bodies over 1mb', async () => {
    const baseUrl = await start()
    let res = await post(baseUrl, {
      ...email,
      bodyHtml: 'x'.repeat(EMAIL_HTML_MAX_LENGTH),
    })
    expect(res.status).toBe(201)

    res = await post(baseUrl, { ...email, bodyHtml: 'x'.repeat(1_100_000) })
    expect(res.status).toBe(413)
    expect((await res.json()) as ApiError).toEqual({
      error: 'Request body too large.',
    })
    expect(await testDb.ticket.count()).toBe(1)
  })
})

describe('createRequireWebhookSecret', () => {
  test('refuses a secret shorter than 32 characters', () => {
    expect(() => createRequireWebhookSecret('short')).toThrow(
      'WEBHOOK_SECRET must be at least 32 characters.',
    )
  })
})
