import { SIGNED_OUT, expect, test, uniqueEmail } from './fixtures.js'

// Calls the API without a browser session, through the client's /api proxy.
test.use({ storageState: SIGNED_OUT })

test('GET /api/me without a session returns 401 Not authenticated', async ({
  request,
}) => {
  const res = await request.get('/api/me')
  expect(res.status()).toBe(401)
  expect(await res.json()).toEqual({ error: 'Not authenticated' })
})

test('public sign-up is refused, and the address cannot sign in afterwards', async ({
  request,
}) => {
  const email = uniqueEmail('student')
  const password = 'a-long-enough-password'

  const signUp = await request.post('/api/auth/sign-up/email', {
    data: { email, password, name: 'Student' },
  })
  expect(signUp.status()).toBe(400)
  expect(await signUp.json()).toMatchObject({
    code: 'EMAIL_PASSWORD_SIGN_UP_DISABLED',
  })

  const signIn = await request.post('/api/auth/sign-in/email', {
    data: { email, password },
  })
  expect(signIn.status()).toBe(401)
})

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

test('API responses carry security headers and no X-Powered-By', async ({
  request,
}) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  const headers = res.headers()
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['x-powered-by']).toBeUndefined()
})
