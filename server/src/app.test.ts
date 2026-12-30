import { afterEach, describe, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Role } from '@helpdesk/shared'
import type {
  CreateUserResponse,
  HealthResponse,
  MeResponse,
  UpdateUserResponse,
  UsersResponse,
} from '@helpdesk/shared'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { createApp, type AppDependencies } from './app.ts'
import { createAuth } from './auth.ts'
import { testDb } from './test/db.ts'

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
function createTestAuth({ rateLimit }: { rateLimit: boolean }) {
  return createAuth({
    database: memoryAdapter({
      user: [],
      session: [],
      account: [],
      verification: [],
    }),
    secret: 'test-secret-that-is-at-least-32-characters-long',
    baseURL: 'http://127.0.0.1',
    rateLimit,
  })
}

// Most tests sign in many times from the same address, so no rate limit here;
// the rate-limit tests below use their own instance.
const auth = createTestAuth({ rateLimit: false })

const password = 'a-long-password'

/**
 * Sign-up is disabled, so create the user the way the seed script does,
 * then sign in and return the session cookie.
 */
async function createUserAndSignIn(
  baseUrl: string,
  {
    email,
    role,
    name = 'Test User',
  }: { email: string; role?: Role; name?: string },
) {
  const ctx = await auth.$context
  const user = await ctx.internalAdapter.createUser<{ role: string }>(
    { email, name, emailVerified: true, ...(role && { role }) },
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

// These tests don't touch tickets; `db` is the (lazily connected) test
// database only because createApp() requires one.
const databaseUp: AppDependencies = {
  checkDatabase: async () => {},
  auth,
  db: testDb,
}
const databaseDown: AppDependencies = {
  checkDatabase: async () => {
    throw new Error('connection refused')
  },
  auth,
  db: testDb,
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

  // Not here: the trustedOrigins check. Better Auth skips it when it detects a
  // test run (bun test sets NODE_ENV=test), so e2e/tests/auth-api.spec.ts
  // covers it against the e2e API.

  test('the session cookie is HttpOnly and SameSite=Lax', async () => {
    const baseUrl = await start(databaseUp)
    await createUserAndSignIn(baseUrl, { email: 'cookie@example.com' })
    const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'cookie@example.com', password }),
    })
    const sessionCookie = res.headers
      .getSetCookie()
      .find((cookie) => cookie.split('=')[0]!.endsWith('session_token'))
    expect(sessionCookie).toBeDefined()
    expect(sessionCookie).toMatch(/;\s*HttpOnly/i)
    expect(sessionCookie).toMatch(/;\s*SameSite=Lax/i)
  })

  test('sign-in ignores the case of the email', async () => {
    const baseUrl = await start(databaseUp)
    await createUserAndSignIn(baseUrl, { email: 'case@example.com' })
    const res = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'CASE@Example.COM', password }),
    })
    expect(res.status).toBe(200)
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

describe('GET /api/users', () => {
  test('returns 401 without a session', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/users`)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Not authenticated' })
  })

  test('returns 403 for an agent', async () => {
    const baseUrl = await start(databaseUp)
    const { cookie } = await createUserAndSignIn(baseUrl, {
      email: 'list-agent@example.com',
    })
    const res = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
  })

  test('returns every user, sorted by name, to an admin', async () => {
    const baseUrl = await start(databaseUp)
    const { user: agent } = await createUserAndSignIn(baseUrl, {
      email: 'listed-agent@example.com',
      name: 'Zoe Agent',
    })
    const { user: admin, cookie } = await createUserAndSignIn(baseUrl, {
      email: 'list-admin@example.com',
      name: 'Amy Admin',
      role: Role.Admin,
    })

    const res = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
    expect(res.status).toBe(200)
    const { users } = (await res.json()) as UsersResponse

    expect(users).toContainEqual({
      id: agent.id,
      name: 'Zoe Agent',
      email: 'listed-agent@example.com',
      role: Role.Agent,
      createdAt: new Date(agent.createdAt).toISOString(),
    })
    expect(users.find((u) => u.id === admin.id)?.role).toBe(Role.Admin)

    // Created Zoe first, but Amy comes first.
    const ids = users.map((u) => u.id)
    expect(ids.indexOf(admin.id)).toBeLessThan(ids.indexOf(agent.id))

    // Only the listed fields: nothing like password hashes or sessions.
    for (const user of users) {
      expect(Object.keys(user).sort()).toEqual([
        'createdAt',
        'email',
        'id',
        'name',
        'role',
      ])
    }
  })
})

describe('POST /api/users', () => {
  const newUser = {
    name: 'New Agent',
    email: 'created-agent@example.com',
    password: 'a-new-password',
  }

  function postUser(baseUrl: string, body: unknown, cookie?: string) {
    return fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cookie && { cookie }),
      },
      body: JSON.stringify(body),
    })
  }

  async function signInAdmin(baseUrl: string, email: string) {
    const { cookie } = await createUserAndSignIn(baseUrl, {
      email,
      role: Role.Admin,
    })
    return cookie
  }

  test('returns 401 without a session', async () => {
    const baseUrl = await start(databaseUp)
    const res = await postUser(baseUrl, newUser)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Not authenticated' })
  })

  test('returns 403 for an agent', async () => {
    const baseUrl = await start(databaseUp)
    const { cookie } = await createUserAndSignIn(baseUrl, {
      email: 'create-agent-agent@example.com',
    })
    const res = await postUser(
      baseUrl,
      { ...newUser, email: 'by-agent@example.com' },
      cookie,
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
  })

  test('creates an agent who can sign in and is listed', async () => {
    const baseUrl = await start(databaseUp)
    const cookie = await signInAdmin(baseUrl, 'create-admin@example.com')

    const res = await postUser(baseUrl, newUser, cookie)
    expect(res.status).toBe(201)
    const { user } = (await res.json()) as CreateUserResponse
    expect(user).toMatchObject({
      name: 'New Agent',
      email: 'created-agent@example.com',
      role: Role.Agent,
    })
    expect(Object.keys(user).sort()).toEqual([
      'createdAt',
      'email',
      'id',
      'name',
      'role',
    ])

    const list = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
    const { users } = (await list.json()) as UsersResponse
    expect(users).toContainEqual(user)

    const signIn = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: newUser.email,
        password: newUser.password,
      }),
    })
    expect(signIn.status).toBe(200)
  })

  test('ignores a role in the body', async () => {
    const baseUrl = await start(databaseUp)
    const cookie = await signInAdmin(baseUrl, 'create-role-admin@example.com')

    const res = await postUser(
      baseUrl,
      { ...newUser, email: 'wants-admin@example.com', role: Role.Admin },
      cookie,
    )
    expect(res.status).toBe(201)
    const { user } = (await res.json()) as CreateUserResponse
    expect(user.role).toBe(Role.Agent)
  })

  test('returns 400 for invalid details', async () => {
    const baseUrl = await start(databaseUp)
    const cookie = await signInAdmin(
      baseUrl,
      'create-invalid-admin@example.com',
    )

    const cases: [unknown, string][] = [
      [
        { ...newUser, email: 'short-name@example.com', name: ' Al ' },
        'Name must be at least 3 characters.',
      ],
      [
        { ...newUser, email: 'short-pass@example.com', password: '1234567' },
        'Password must be at least 8 characters.',
      ],
      [{ ...newUser, email: 'not-an-email' }, 'Enter a valid email address.'],
      [
        { ...newUser, email: 'long-name@example.com', name: 'a'.repeat(101) },
        'Name must be at most 100 characters.',
      ],
    ]
    for (const [body, error] of cases) {
      const res = await postUser(baseUrl, body, cookie)
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error })
    }
  })

  test('returns 409 when the email is taken, in any case', async () => {
    const baseUrl = await start(databaseUp)
    const cookie = await signInAdmin(baseUrl, 'create-dup-admin@example.com')
    const user = { ...newUser, email: 'duplicate@example.com' }

    expect((await postUser(baseUrl, user, cookie)).status).toBe(201)
    const res = await postUser(
      baseUrl,
      { ...user, email: 'Duplicate@Example.com' },
      cookie,
    )
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: 'A user with this email already exists.',
    })
  })
})

describe('PATCH /api/users/:id', () => {
  function patchUser(
    baseUrl: string,
    id: string,
    body: unknown,
    cookie?: string,
  ) {
    return fetch(`${baseUrl}/api/users/${id}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        ...(cookie && { cookie }),
      },
      body: JSON.stringify(body),
    })
  }

  function signIn(baseUrl: string, email: string, pass: string) {
    return fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: pass }),
    })
  }

  function me(baseUrl: string, cookie: string) {
    return fetch(`${baseUrl}/api/me`, { headers: { cookie } })
  }

  /** An admin and an agent, both signed in, with distinct emails per test. */
  async function adminAndAgent(baseUrl: string, prefix: string) {
    const admin = await createUserAndSignIn(baseUrl, {
      email: `${prefix}-admin@example.com`,
      name: 'Edit Admin',
      role: Role.Admin,
    })
    const agent = await createUserAndSignIn(baseUrl, {
      email: `${prefix}-agent@example.com`,
      name: 'Edit Agent',
    })
    return { admin, agent }
  }

  test('returns 401 without a session', async () => {
    const baseUrl = await start(databaseUp)
    const res = await patchUser(baseUrl, 'any-id', {
      name: 'Someone',
      email: 'someone@example.com',
    })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Not authenticated' })
  })

  test('returns 403 for an agent', async () => {
    const baseUrl = await start(databaseUp)
    const { agent } = await adminAndAgent(baseUrl, 'edit-403')
    const res = await patchUser(
      baseUrl,
      agent.user.id,
      { name: 'Promoted Me', email: 'edit-403-agent@example.com' },
      agent.cookie,
    )
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
  })

  test('returns 404 for an unknown user', async () => {
    const baseUrl = await start(databaseUp)
    const { admin } = await adminAndAgent(baseUrl, 'edit-404')
    const res = await patchUser(
      baseUrl,
      'no-such-user',
      { name: 'Nobody', email: 'nobody@example.com' },
      admin.cookie,
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'User not found.' })
  })

  test('changes name and email and keeps the password and sessions without one', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'edit-details')

    const res = await patchUser(
      baseUrl,
      agent.user.id,
      {
        name: 'Renamed Agent',
        email: 'Edit-Renamed@Example.com',
        password: '',
      },
      admin.cookie,
    )
    expect(res.status).toBe(200)
    const { user } = (await res.json()) as UpdateUserResponse
    expect(user).toMatchObject({
      id: agent.user.id,
      name: 'Renamed Agent',
      email: 'edit-renamed@example.com',
      role: Role.Agent,
    })

    const list = await fetch(`${baseUrl}/api/users`, {
      headers: { cookie: admin.cookie },
    })
    const { users } = (await list.json()) as UsersResponse
    expect(users).toContainEqual(user)

    // Same password, new email; the agent's session still works.
    expect((await me(baseUrl, agent.cookie)).status).toBe(200)
    expect(
      (await signIn(baseUrl, 'edit-renamed@example.com', password)).status,
    ).toBe(200)
  })

  test('a new password replaces the old one and signs the user out', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'edit-pass')

    const res = await patchUser(
      baseUrl,
      agent.user.id,
      {
        name: 'Edit Agent',
        email: 'edit-pass-agent@example.com',
        password: 'a-brand-new-password',
      },
      admin.cookie,
    )
    expect(res.status).toBe(200)

    expect((await me(baseUrl, agent.cookie)).status).toBe(401)
    expect(
      (await signIn(baseUrl, 'edit-pass-agent@example.com', password)).status,
    ).toBe(401)
    expect(
      (
        await signIn(
          baseUrl,
          'edit-pass-agent@example.com',
          'a-brand-new-password',
        )
      ).status,
    ).toBe(200)
    // Other users' sessions are untouched.
    expect((await me(baseUrl, admin.cookie)).status).toBe(200)
  })

  test('an admin who changes their own password stays signed in', async () => {
    const baseUrl = await start(databaseUp)
    const { admin } = await adminAndAgent(baseUrl, 'edit-self')

    const res = await patchUser(
      baseUrl,
      admin.user.id,
      {
        name: 'Edit Admin',
        email: 'edit-self-admin@example.com',
        password: 'my-new-admin-password',
      },
      admin.cookie,
    )
    expect(res.status).toBe(200)
    const meRes = await me(baseUrl, admin.cookie)
    expect(meRes.status).toBe(200)
    expect(((await meRes.json()) as MeResponse).user.role).toBe(Role.Admin)
  })

  test('returns 409 when another user has the email, but not for their own', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'edit-dup')

    const taken = await patchUser(
      baseUrl,
      agent.user.id,
      { name: 'Edit Agent', email: 'EDIT-DUP-ADMIN@example.com' },
      admin.cookie,
    )
    expect(taken.status).toBe(409)
    expect(await taken.json()).toEqual({
      error: 'A user with this email already exists.',
    })

    const own = await patchUser(
      baseUrl,
      agent.user.id,
      { name: 'Edit Agent', email: 'EDIT-DUP-AGENT@example.com' },
      admin.cookie,
    )
    expect(own.status).toBe(200)
  })

  test('returns 400 for invalid details', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'edit-invalid')
    const valid = {
      name: 'Edit Agent',
      email: 'edit-invalid-agent@example.com',
    }

    const cases: [unknown, string][] = [
      [{ ...valid, name: 'Al' }, 'Name must be at least 3 characters.'],
      [{ ...valid, email: 'nope' }, 'Enter a valid email address.'],
      [
        { ...valid, password: '1234567' },
        'Password must be at least 8 characters.',
      ],
    ]
    for (const [body, error] of cases) {
      const res = await patchUser(baseUrl, agent.user.id, body, admin.cookie)
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error })
    }
  })

  test('ignores a role in the body', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'edit-role')

    const res = await patchUser(
      baseUrl,
      agent.user.id,
      {
        name: 'Edit Agent',
        email: 'edit-role-agent@example.com',
        role: Role.Admin,
      },
      admin.cookie,
    )
    expect(res.status).toBe(200)
    expect(((await res.json()) as UpdateUserResponse).user.role).toBe(
      Role.Agent,
    )
    const meRes = await me(baseUrl, agent.cookie)
    expect(((await meRes.json()) as MeResponse).user.role).toBe(Role.Agent)
  })
})

describe('DELETE /api/users/:id', () => {
  function deleteUser(baseUrl: string, id: string, cookie?: string) {
    return fetch(`${baseUrl}/api/users/${id}`, {
      method: 'DELETE',
      headers: cookie ? { cookie } : {},
    })
  }

  function signIn(baseUrl: string, email: string) {
    return fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
  }

  /** An admin and an agent, both signed in, with distinct emails per test. */
  async function adminAndAgent(baseUrl: string, prefix: string) {
    const admin = await createUserAndSignIn(baseUrl, {
      email: `${prefix}-admin@example.com`,
      name: 'Delete Admin',
      role: Role.Admin,
    })
    const agent = await createUserAndSignIn(baseUrl, {
      email: `${prefix}-agent@example.com`,
      name: 'Delete Agent',
    })
    return { admin, agent }
  }

  async function listedIds(baseUrl: string, cookie: string) {
    const res = await fetch(`${baseUrl}/api/users`, { headers: { cookie } })
    const { users } = (await res.json()) as UsersResponse
    return users.map((user) => user.id)
  }

  test('returns 401 without a session', async () => {
    const baseUrl = await start(databaseUp)
    const res = await deleteUser(baseUrl, 'any-id')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Not authenticated' })
  })

  test('returns 403 for an agent', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-403')
    const res = await deleteUser(baseUrl, admin.user.id, agent.cookie)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Forbidden' })
    expect(await listedIds(baseUrl, admin.cookie)).toContain(admin.user.id)
  })

  test('returns 404 for an unknown user', async () => {
    const baseUrl = await start(databaseUp)
    const { admin } = await adminAndAgent(baseUrl, 'delete-404')
    const res = await deleteUser(baseUrl, 'no-such-user', admin.cookie)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'User not found.' })
  })

  test('refuses to delete the admin', async () => {
    const baseUrl = await start(databaseUp)
    const { admin } = await adminAndAgent(baseUrl, 'delete-admin')

    const res = await deleteUser(baseUrl, admin.user.id, admin.cookie)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'The admin cannot be deleted.' })

    expect(await listedIds(baseUrl, admin.cookie)).toContain(admin.user.id)
    const me = await fetch(`${baseUrl}/api/me`, {
      headers: { cookie: admin.cookie },
    })
    expect(me.status).toBe(200)
  })

  test('hides the user, ends their session and blocks sign-in', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-agent')

    const res = await deleteUser(baseUrl, agent.user.id, admin.cookie)
    expect(res.status).toBe(204)

    expect(await listedIds(baseUrl, admin.cookie)).not.toContain(agent.user.id)
    const me = await fetch(`${baseUrl}/api/me`, {
      headers: { cookie: agent.cookie },
    })
    expect(me.status).toBe(401)
    const again = await signIn(baseUrl, 'delete-agent-agent@example.com')
    expect(again.status).toBe(401)
  })

  test('keeps the row but blocks a session even if the email were known', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-row')
    await deleteUser(baseUrl, agent.user.id, admin.cookie)

    // Soft delete: the row is still there, marked, with the email moved aside.
    const ctx = await auth.$context
    const row = (await ctx.internalAdapter.findUserById(agent.user.id)) as {
      email: string
      deletedAt?: Date | null
      deletedEmail?: string | null
    } | null
    expect(row).not.toBeNull()
    expect(row!.deletedAt).toBeInstanceOf(Date)
    expect(row!.deletedEmail).toBe('delete-row-agent@example.com')
    // Better Auth stores emails in lower case.
    expect(row!.email).toBe(
      `deleted+${agent.user.id.toLowerCase()}@deleted.invalid`,
    )

    // Even with the placeholder email and the right password, no session.
    expect((await signIn(baseUrl, row!.email)).status).toBe(401)
  })

  test('frees the email for a new user', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-reuse')
    await deleteUser(baseUrl, agent.user.id, admin.cookie)

    const res = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: admin.cookie },
      body: JSON.stringify({
        name: 'Replacement Agent',
        email: 'delete-reuse-agent@example.com',
        password: 'a-new-password',
      }),
    })
    expect(res.status).toBe(201)
    const { user } = (await res.json()) as CreateUserResponse
    expect(user.id).not.toBe(agent.user.id)
  })

  test('retrying repairs a delete that failed before ending the sessions', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-retry')
    // As if deleteUser() stopped after marking the user: still signed in.
    const ctx = await auth.$context
    await ctx.internalAdapter.updateUser(agent.user.id, {
      deletedAt: new Date(),
    })
    const before = await fetch(`${baseUrl}/api/me`, {
      headers: { cookie: agent.cookie },
    })
    expect(before.status).toBe(200)

    const res = await deleteUser(baseUrl, agent.user.id, admin.cookie)
    expect(res.status).toBe(404)
    const after = await fetch(`${baseUrl}/api/me`, {
      headers: { cookie: agent.cookie },
    })
    expect(after.status).toBe(401)
  })

  test('server code cannot create a session for a deleted user', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-direct')
    await deleteUser(baseUrl, agent.user.id, admin.cookie)

    // No request context: the session hook still checks.
    const ctx = await auth.$context
    await expect(
      ctx.internalAdapter.createSession(agent.user.id),
    ).rejects.toThrow('Invalid email or password')
  })

  test('a deleted user can be neither deleted again nor edited', async () => {
    const baseUrl = await start(databaseUp)
    const { admin, agent } = await adminAndAgent(baseUrl, 'delete-twice')
    await deleteUser(baseUrl, agent.user.id, admin.cookie)

    expect(
      (await deleteUser(baseUrl, agent.user.id, admin.cookie)).status,
    ).toBe(404)
    const edit = await fetch(`${baseUrl}/api/users/${agent.user.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: admin.cookie },
      body: JSON.stringify({
        name: 'Back Again',
        email: 'delete-twice-agent@example.com',
      }),
    })
    expect(edit.status).toBe(404)
  })
})

describe('sign-in rate limit', () => {
  // Better Auth allows 3 sign-in attempts per 10 seconds per client IP.
  // Its in-memory counts are shared by every instance in the process, so each
  // test uses its own client IP (via a trusted loopback proxy); only the
  // spoofing test uses the real 127.0.0.1 address.
  function signIn(baseUrl: string, headers: Record<string, string> = {}) {
    return fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({
        email: 'nobody@example.com',
        password: 'wrong-password',
      }),
    })
  }

  test('the 4th attempt within 10 seconds gets 429', async () => {
    const baseUrl = await start({
      ...databaseUp,
      auth: createTestAuth({ rateLimit: true }),
      trustProxy: 'loopback',
    })
    const client = { 'x-forwarded-for': '192.0.2.50' }
    for (let i = 0; i < 3; i++) {
      expect((await signIn(baseUrl, client)).status).toBe(401)
    }
    expect((await signIn(baseUrl, client)).status).toBe(429)
  })

  test('a spoofed X-Forwarded-For or client IP header does not bypass it', async () => {
    const baseUrl = await start({
      ...databaseUp,
      auth: createTestAuth({ rateLimit: true }),
    })
    const statuses: number[] = []
    for (let i = 1; i <= 4; i++) {
      const res = await signIn(baseUrl, {
        'x-forwarded-for': `203.0.113.${i}`,
        'x-helpdesk-client-ip': `198.51.100.${i}`,
      })
      statuses.push(res.status)
    }
    expect(statuses).toEqual([401, 401, 401, 429])
  })

  test('behind a trusted proxy, clients are limited separately', async () => {
    const baseUrl = await start({
      ...databaseUp,
      auth: createTestAuth({ rateLimit: true }),
      trustProxy: 'loopback',
    })
    // Four different clients, as reported by the (loopback) proxy.
    for (let i = 1; i <= 4; i++) {
      const res = await signIn(baseUrl, { 'x-forwarded-for': `203.0.113.${i}` })
      expect(res.status).toBe(401)
    }
  })
})

describe('security headers', () => {
  test('are set, and X-Powered-By is not', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.headers.get('x-powered-by')).toBeNull()
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
    expect(res.headers.get('content-security-policy')).toContain(
      "default-src 'self'",
    )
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
