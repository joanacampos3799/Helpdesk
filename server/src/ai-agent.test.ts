// The AI agent (ensureAiAgent / findAiAgentId, `bun run db:seed:ai`) and what
// people can't do with it, against the server-test database.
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
import { AI_AGENT_ID, Role } from '@helpdesk/shared'
import type { UsersResponse } from '@helpdesk/shared'
import {
  AI_AGENT_EMAIL,
  AI_AGENT_NAME,
  ensureAiAgent,
  findAiAgentId,
} from './ai-agent.ts'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import { resetTestDb, testDb } from './test/db.ts'
import { createCredentialUser } from './users.ts'

const auth = createAuth({
  database: prismaAdapter(testDb, { provider: 'postgresql' }),
  secret: 'test-secret-that-is-at-least-32-characters-long',
  baseURL: 'http://127.0.0.1',
  rateLimit: false,
})

const password = 'a-long-password'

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

function signIn(email: string, pw = password) {
  return fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: pw }),
  })
}

/** Creates the admin and signs them in; returns their session cookie. */
async function adminCookie() {
  const email = 'admin@example.com'
  await createCredentialUser(auth, {
    email,
    password,
    name: 'Admin',
    role: Role.Admin,
  })
  const res = await signIn(email)
  expect(res.status).toBe(200)
  return res.headers.get('set-cookie')!.split(';')[0]!
}

describe('ensureAiAgent', () => {
  test('creates the AI agent once: an agent named AI', async () => {
    expect(await ensureAiAgent(testDb)).toBe('created')
    expect(await ensureAiAgent(testDb)).toBe('exists')

    const users = await testDb.user.findMany()
    expect(users).toHaveLength(1)
    expect(users[0]).toMatchObject({
      id: AI_AGENT_ID,
      name: AI_AGENT_NAME,
      email: AI_AGENT_EMAIL,
      role: Role.Agent,
      deletedAt: null,
    })
    // No password: nobody can sign in as it.
    expect(await testDb.account.count()).toBe(0)
  })

  test('leaves a deleted AI agent deleted', async () => {
    await ensureAiAgent(testDb)
    await testDb.user.update({
      where: { id: AI_AGENT_ID },
      data: { deletedAt: new Date() },
    })
    expect(await ensureAiAgent(testDb)).toBe('deleted')
    expect(await findAiAgentId(testDb)).toBeNull()
  })
})

describe('findAiAgentId', () => {
  test('is the AI agent once seeded, null before', async () => {
    expect(await findAiAgentId(testDb)).toBeNull()
    await ensureAiAgent(testDb)
    expect(await findAiAgentId(testDb)).toBe(AI_AGENT_ID)
  })
})

describe('the AI agent in the API', () => {
  test('nobody can sign in as it', async () => {
    await ensureAiAgent(testDb)
    const res = await signIn(AI_AGENT_EMAIL, 'any-password-at-all')
    expect(res.status).toBe(401)
  })

  test('is listed, but the admin can neither edit nor delete it', async () => {
    await ensureAiAgent(testDb)
    const cookie = await adminCookie()

    const list = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
    const { users } = (await list.json()) as UsersResponse
    expect(users.map((user) => user.id)).toContain(AI_AGENT_ID)

    const edit = await fetch(`${baseUrl}/api/users/${AI_AGENT_ID}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Not the AI',
        email: 'me@example.com',
        password: 'a-new-password',
      }),
    })
    expect(edit.status).toBe(400)
    expect(await edit.json()).toEqual({
      error: 'The AI agent cannot be edited.',
    })

    const remove = await fetch(`${baseUrl}/api/users/${AI_AGENT_ID}`, {
      method: 'DELETE',
      headers: { cookie },
    })
    expect(remove.status).toBe(400)
    expect(await remove.json()).toEqual({
      error: 'The AI agent cannot be deleted.',
    })

    // Unchanged, and still no password.
    expect(
      await testDb.user.findUniqueOrThrow({ where: { id: AI_AGENT_ID } }),
    ).toMatchObject({
      name: AI_AGENT_NAME,
      email: AI_AGENT_EMAIL,
      deletedAt: null,
    })
    expect(await testDb.account.count({ where: { userId: AI_AGENT_ID } })).toBe(
      0,
    )
  })
})
