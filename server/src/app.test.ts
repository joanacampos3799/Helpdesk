import { afterEach, describe, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { HealthResponse, MeResponse } from '@helpdesk/shared'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { createApp, type AppDependencies } from './app.ts'
import { createAuth } from './auth.ts'

let server: Server | undefined

async function start(deps: AppDependencies): Promise<string> {
  server = await new Promise<Server>((resolve) => {
    const s = createApp(deps).listen(0, () => resolve(s))
  })
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

afterEach(() => {
  server?.close()
  server = undefined
})

// In-memory Better Auth, so tests need no database.
const auth = createAuth({
  database: memoryAdapter({
    user: [],
    session: [],
    account: [],
    verification: [],
  }),
  secret: 'test-secret-that-is-at-least-32-characters-long',
  baseURL: 'http://127.0.0.1',
})

const databaseUp: AppDependencies = { checkDatabase: async () => {}, auth }
const databaseDown: AppDependencies = {
  checkDatabase: async () => {
    throw new Error('connection refused')
  },
  auth,
}

describe('GET /api/health', () => {
  test('returns 200 when the database answers', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as HealthResponse
    expect(body.status).toBe('ok')
    expect(body.database).toBe('ok')
    expect(typeof body.timestamp).toBe('string')
  })

  test('returns 503 when the database is unreachable', async () => {
    const baseUrl = await start(databaseDown)
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.status).toBe(503)
    const body = (await res.json()) as HealthResponse
    expect(body.status).toBe('error')
    expect(body.database).toBe('unreachable')
  })
})

describe('auth', () => {
  test('the auth handler is mounted', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/auth/ok`)
    expect(res.status).toBe(200)
  })

  test('public sign-up is rejected', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'student@example.com',
        password: 'a-long-password',
        name: 'Student',
      }),
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { code: string }
    expect(body.code).toBe('EMAIL_PASSWORD_SIGN_UP_DISABLED')
  })
})

describe('GET /api/me', () => {
  test('returns 401 without a session', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/me`)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Not authenticated' })
  })

  test('returns the logged-in user', async () => {
    // Sign-up is disabled, so create the user the way the seed script does.
    const ctx = await auth.$context
    const user = await ctx.internalAdapter.createUser(
      { email: 'agent@example.com', name: 'Agent', emailVerified: true },
      { method: 'email-password' },
    )
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: await ctx.password.hash('a-long-password'),
    })

    const baseUrl = await start(databaseUp)
    const signIn = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'agent@example.com',
        password: 'a-long-password',
      }),
    })
    expect(signIn.status).toBe(200)
    const cookie = signIn.headers.get('set-cookie')!.split(';')[0]!

    const res = await fetch(`${baseUrl}/api/me`, { headers: { cookie } })
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeResponse
    expect(body.user).toEqual({
      id: user.id,
      name: 'Agent',
      email: 'agent@example.com',
    })
  })
})

describe('unknown API route', () => {
  test('returns a JSON 404', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/does-not-exist`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not found' })
  })
})
