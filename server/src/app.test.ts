import { afterEach, describe, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Role } from '@helpdesk/shared'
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

const password = 'a-long-password'

/**
 * Sign-up is disabled, so create the user the way the seed script does,
 * then sign in and return the session cookie.
 */
async function createUserAndSignIn(
  baseUrl: string,
  { email, role }: { email: string; role?: Role },
) {
  const ctx = await auth.$context
  const user = await ctx.internalAdapter.createUser<{ role: string }>(
    { email, name: 'Test User', emailVerified: true, ...(role && { role }) },
    { method: 'email-password' },
  )
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: await ctx.password.hash(password),
  })

  const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  expect(res.status).toBe(200)
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!
  return { user, cookie }
}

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

  test('returns the logged-in user with their role', async () => {
    const baseUrl = await start(databaseUp)
    const { user, cookie } = await createUserAndSignIn(baseUrl, {
      email: 'me@example.com',
    })

    const res = await fetch(`${baseUrl}/api/me`, { headers: { cookie } })
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeResponse
    expect(body.user).toEqual({
      id: user.id,
      name: 'Test User',
      email: 'me@example.com',
      role: Role.Agent,
    })
  })
})

describe('roles', () => {
  test('new users get the agent role', async () => {
    const baseUrl = await start(databaseUp)
    const { user } = await createUserAndSignIn(baseUrl, {
      email: 'new-agent@example.com',
    })
    expect(user.role).toBe(Role.Agent)
  })

  test('an admin is reported as admin', async () => {
    const baseUrl = await start(databaseUp)
    const { cookie } = await createUserAndSignIn(baseUrl, {
      email: 'admin@example.com',
      role: Role.Admin,
    })
    const res = await fetch(`${baseUrl}/api/me`, { headers: { cookie } })
    const body = (await res.json()) as MeResponse
    expect(body.user.role).toBe(Role.Admin)
  })

  test('users cannot change their own role', async () => {
    const baseUrl = await start(databaseUp)
    const { cookie } = await createUserAndSignIn(baseUrl, {
      email: 'sneaky@example.com',
    })
    await fetch(`${baseUrl}/api/auth/update-user`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: Role.Admin }),
    })
    const res = await fetch(`${baseUrl}/api/me`, { headers: { cookie } })
    const body = (await res.json()) as MeResponse
    expect(body.user.role).toBe(Role.Agent)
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
