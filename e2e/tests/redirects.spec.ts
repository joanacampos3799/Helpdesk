import { expect, submitLogin, test } from './fixtures.js'

// The whole sign-in round trip: the session loader's redirect, the real
// sign-in, the session cookie and the action's redirect back. Each step on
// its own is a unit test (client/src/helpers/session.test.ts,
// client/src/pages/login/login.test.ts, server/src/app.test.ts).
test('a signed-out visit to /users goes to /login, and signing in comes back to it', async ({
  page,
  admin,
}) => {
  await page.goto('/users?x=1')
  await expect(page).toHaveURL(
    `/login?redirectTo=${encodeURIComponent('/users?x=1')}`,
  )
  await submitLogin(page, admin)
  await expect(page).toHaveURL('/users?x=1')
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
})
