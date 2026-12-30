import { SIGNED_OUT, expect, test } from './fixtures.js'

// Calls the API without a browser session, through the client's /api proxy.
test.use({ storageState: SIGNED_OUT })

// Only e2e: Better Auth skips its origin check when it detects a test run
// (bun test sets NODE_ENV=test), so the server tests can't see it.
test('sign-in from an untrusted Origin is refused with 403 Invalid origin', async ({
  request,
  admin,
  appOrigin,
}) => {
  const credentials = { email: admin.email, password: admin.password }

  const fromElsewhere = await request.post('/api/auth/sign-in/email', {
    headers: { origin: 'https://evil.example' },
    data: credentials,
  })
  expect(fromElsewhere.status()).toBe(403)
  expect(await fromElsewhere.json()).toMatchObject({
    code: 'INVALID_ORIGIN',
    message: 'Invalid origin',
  })
  expect(fromElsewhere.headers()['set-cookie']).toBeUndefined()

  // The same request from the app's own origin works, so the origin is what
  // was refused.
  const fromApp = await request.post('/api/auth/sign-in/email', {
    headers: { origin: appOrigin },
    data: credentials,
  })
  expect(fromApp.status()).toBe(200)
})
