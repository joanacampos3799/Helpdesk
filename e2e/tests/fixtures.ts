import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { test as base, expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

export { expect }

/** A user the e2e seed creates (server/src/reset-test-db.ts). */
export interface TestUser {
  email: string
  password: string
  name: string
}

export type TestRole = 'admin' | 'agent'

/** Body of GET /api/me (MeResponse in @helpdesk/shared, which e2e doesn't depend on). */
export interface MeBody {
  user: { id: string; name: string; email: string; role: TestRole }
}

/** Signed-in sessions saved by auth.setup.ts, for `test.use({ storageState })`. */
export const STORAGE_STATE: Record<TestRole, string> = {
  admin: fileURLToPath(new URL('../.auth/admin.json', import.meta.url)),
  agent: fileURLToPath(new URL('../.auth/agent.json', import.meta.url)),
}

/** No cookies: a signed-out browser. */
export const SIGNED_OUT = { cookies: [], origins: [] }

// The credentials live in server/.env.e2e, which the test API and the seed
// also read. Parsed here (not loaded into process.env) so the runner's
// environment, which the web servers inherit, stays unchanged.
const ENV_FILE = fileURLToPath(
  new URL('../../server/.env.e2e', import.meta.url),
)
let env: NodeJS.Dict<string> | undefined

function e2eVar(name: string): string | undefined {
  if (!env) {
    let content: string
    try {
      content = readFileSync(ENV_FILE, 'utf8')
    } catch {
      throw new Error(
        `Cannot read ${ENV_FILE}. Copy server/.env.e2e.example to server/.env.e2e and fill it in.`,
      )
    }
    env = parseEnv(content)
  }
  return env[name] || undefined
}

function requiredVar(name: string): string {
  const value = e2eVar(name)
  if (!value) {
    throw new Error(
      `${name} is missing from server/.env.e2e. Add it (see server/.env.e2e.example).`,
    )
  }
  return value
}

/** Credentials of the seeded admin or agent. Read lazily, so listing tests needs no env file. */
export function testUser(role: TestRole): TestUser {
  return role === 'admin'
    ? {
        email: requiredVar('SEED_EMAIL'),
        password: requiredVar('SEED_PASSWORD'),
        // Same default as server/src/seed.ts.
        name: e2eVar('SEED_NAME') ?? 'Admin',
      }
    : {
        email: requiredVar('E2E_AGENT_EMAIL'),
        password: requiredVar('E2E_AGENT_PASSWORD'),
        name: requiredVar('E2E_AGENT_NAME'),
      }
}

/** Header that carries the inbound email webhook's shared secret. */
export const WEBHOOK_SECRET_HEADER = 'X-Webhook-Secret'

/**
 * The inbound email webhook's shared secret (WEBHOOK_SECRET in
 * server/.env.e2e, which the test API also reads).
 */
export function webhookSecret(): string {
  const secret = requiredVar('WEBHOOK_SECRET')
  if (secret.length < 32) {
    throw new Error(
      'WEBHOOK_SECRET in server/.env.e2e must be at least 32 characters (the API refuses a shorter one).',
    )
  }
  return secret
}

/**
 * URL of the test API (BETTER_AUTH_URL in server/.env.e2e). The webhook is
 * called on it directly, as the email provider would, not through the client.
 */
export function apiUrl(): string {
  return requiredVar('BETTER_AUTH_URL')
}

/** Body of POST /api/inbound-email (InboundEmail in @helpdesk/shared). */
export interface InboundEmailBody {
  from: string
  fromName?: string
  subject: string
  body: string
  bodyHtml?: string
}

/** Answer of POST /api/inbound-email (InboundEmailResponse). */
export interface InboundEmailResult {
  ticket: { id: number }
}

/** A valid inbound email whose subject and sender no other test uses. */
export function newInboundEmail(
  overrides: Partial<InboundEmailBody> = {},
): InboundEmailBody {
  const suffix = randomUUID()
  const short = suffix.slice(0, 8)
  return {
    from: `student-${short}@uni.example`,
    fromName: `Student ${short}`,
    subject: `E2E inbound ${suffix}`,
    body: `I cannot open my course materials. (${short})`,
    ...overrides,
  }
}

/**
 * Number of tickets whose subject or sender email contains `text`, as a
 * signed-in user sees them (GET /api/tickets?q=). `request` must carry a
 * session, e.g. `page.request` with a saved storageState.
 */
export async function countTickets(
  request: APIRequestContext,
  text: string,
): Promise<number> {
  const res = await request.get('/api/tickets', { params: { q: text } })
  expect(res.status(), 'GET /api/tickets as a signed-in user').toBe(200)
  const body = (await res.json()) as { total: number }
  return body.total
}

/** An address no seeded user has. */
export function uniqueEmail(prefix = 'nobody'): string {
  return `${prefix}-${randomUUID()}@example.com`
}

/** The login form's fields and button. */
export function loginForm(page: Page) {
  return {
    title: page.getByText('Sign in to Helpdesk'),
    email: page.getByLabel('Email', { exact: true }),
    password: page.getByLabel('Password', { exact: true }),
    submit: page.getByRole('button', { name: 'Sign in', exact: true }),
  }
}

/** Fills in and submits the login form on the current page. */
export async function submitLogin(
  page: Page,
  { email, password }: Pick<TestUser, 'email' | 'password'>,
) {
  const form = loginForm(page)
  await form.email.fill(email)
  await form.password.fill(password)
  await form.submit.click()
}

/** The home page's greeting for `user`. */
export function welcomeHeading(page: Page, user: TestUser) {
  return page.getByRole('heading', { name: `Welcome, ${user.name}` })
}

/**
 * Signs in through the login page and waits for the home page. Gives the test
 * its own session, so it can sign out without ending the shared saved ones.
 */
export async function signIn(page: Page, user: TestUser) {
  await page.goto('/login')
  await submitLogin(page, user)
  await expect(page).toHaveURL('/')
  await expect(welcomeHeading(page, user)).toBeVisible()
}

/** The alert the login page shows when sign-in fails. */
export function signInError(page: Page) {
  return page.getByRole('alert').filter({ hasText: 'Could not sign in' })
}

/** Signs in through the login page and expects it to fail with the generic message. */
export async function expectSignInRefused(
  page: Page,
  user: Pick<TestUser, 'email' | 'password'>,
) {
  await page.goto('/login')
  await submitLogin(page, user)
  await expect(signInError(page)).toContainText('Invalid email or password.')
  await expect(page).toHaveURL('/login')
}

/** Credentials for a user a test creates itself, unique to that test. */
export function newUserData(prefix = 'user'): TestUser {
  const suffix = randomUUID().slice(0, 8)
  return {
    name: `E2E ${prefix} ${suffix}`,
    email: `${prefix}-${suffix}@example.com`,
    password: `pw-${randomUUID()}`,
  }
}

interface Fixtures {
  /** The seeded admin's credentials. */
  admin: TestUser
  /** The seeded agent's credentials. */
  agent: TestUser
  /** Origin of the client the tests run against (Better Auth's trusted origin). */
  appOrigin: string
  /**
   * A page in its own signed-out browser context, next to `page`: for signing
   * in as another user while `page` stays signed in.
   */
  otherPage: Page
  /**
   * A request context for the inbound email webhook: no cookies and the test
   * API itself as `baseURL`, like the email provider calling it.
   */
  webhook: APIRequestContext
}

export const test = base.extend<Fixtures>({
  // Playwright requires an object pattern here, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  admin: async ({}, provide) => {
    await provide(testUser('admin'))
  },
  // oxlint-disable-next-line no-empty-pattern
  agent: async ({}, provide) => {
    await provide(testUser('agent'))
  },
  appOrigin: async ({ baseURL }, provide) => {
    if (!baseURL) throw new Error('baseURL is not set in playwright.config.ts')
    await provide(new URL(baseURL).origin)
  },
  otherPage: async ({ browser, baseURL }, provide) => {
    const context = await browser.newContext({
      baseURL,
      storageState: SIGNED_OUT,
    })
    await provide(await context.newPage())
    await context.close()
  },
  webhook: async ({ playwright }, provide) => {
    const context = await playwright.request.newContext({
      baseURL: apiUrl(),
      storageState: SIGNED_OUT,
    })
    await provide(context)
    await context.dispose()
  },
})
