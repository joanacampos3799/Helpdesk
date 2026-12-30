import {
  STORAGE_STATE,
  expect,
  loginForm,
  signIn,
  test,
  welcomeHeading,
} from './fixtures.js'

// The session cookie in a real browser. Its flags (HttpOnly, SameSite) are
// checked by the server tests (server/src/app.test.ts).
test.describe('saved session', () => {
  test.use({ storageState: STORAGE_STATE.agent })

  test('the session survives a page reload', async ({ page, agent }) => {
    await page.goto('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
  })
})

// These tests sign out, which ends the session in the database. Each signs in
// itself so the shared saved sessions stay valid for the other tests.
test.describe('signing out', () => {
  test('Sign out in the nav goes to /login and ends the session', async ({
    page,
    admin,
  }) => {
    await signIn(page, admin)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL('/login')
    await expect(loginForm(page).title).toBeVisible()

    await page.goto('/')
    await expect(page).toHaveURL('/login')

    const me = await page.request.get('/api/me')
    expect(me.status()).toBe(401)
  })

  // Gap: sessionLoader's comment says an ended session "is noticed on the next
  // navigation", but React Router only re-runs the parent `app` loader when the
  // URL, search or route params change for that route, or after an action. A
  // client-side move from / to /users keeps the stale session, so the other
  // tab still shows the Users page (its API calls do get 401).
  test.fixme('signing out in one tab sends the other tab to /login on its next in-app navigation', async ({
    page,
    context,
    admin,
  }) => {
    await signIn(page, admin)
    const otherTab = await context.newPage()
    await otherTab.goto('/')
    await expect(welcomeHeading(otherTab, admin)).toBeVisible()

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL('/login')

    await otherTab
      .getByRole('navigation')
      .getByRole('link', { name: 'Users' })
      .click()
    await expect(otherTab).toHaveURL(/\/login/)
  })
})
