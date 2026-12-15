import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against their own API, client and database, on ports
// that don't clash with `bun run dev` (API 3000, client 5173):
// - API on 3001, using server/.env.e2e (database helpdesk_test). Before it
//   starts, `e2e:reset` wipes that database, re-applies migrations and seeds
//   the admin from SEED_EMAIL / SEED_PASSWORD in server/.env.e2e.
// - Client (Vite) on 5174, proxying /api to the test API.
// Keep these ports in step with server/.env.e2e (PORT, BETTER_AUTH_URL,
// CLIENT_ORIGIN).
const API_URL = 'http://localhost:3001'
const CLIENT_URL = 'http://localhost:5174'

const isCI = !!process.env.CI

export default defineConfig({
  testDir: './tests',
  // All tests share one database, so run them one at a time. Allow parallel
  // runs only once tests don't depend on each other's data.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? 'github' : 'html',

  use: {
    baseURL: CLIENT_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    // Signs in as the admin and the agent through the login page once and
    // saves each session under e2e/.auth/ (see tests/auth.setup.ts).
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],

  webServer: [
    {
      name: 'API',
      cwd: '../server',
      // Fresh database on every run, so never reuse a running test API.
      command: 'bun run e2e:reset && bun run e2e:start',
      url: `${API_URL}/api/health`,
      reuseExistingServer: false,
      stdout: 'pipe',
      timeout: 120_000,
    },
    {
      name: 'Client',
      cwd: '../client',
      // --bypass-lock: Vite refuses a second dev server for the same project
      // while `bun run dev` is running; this one uses its own port.
      command: 'bun run dev --port 5174 --strictPort --bypass-lock',
      url: CLIENT_URL,
      env: { ...process.env, API_URL } as Record<string, string>,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
