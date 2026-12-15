import {
  STORAGE_STATE,
  expect,
  loginForm,
  signIn,
  test,
  welcomeHeading,
} from './fixtures.js'

test.describe('saved session', () => {
  test.use({ storageState: STORAGE_STATE.agent })

  test('the session survives a page reload', async ({ page, agent }) => {
    await page.goto('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
  })

  test('the session is shared by a new page in the same browser', async ({
    context,
    agent,
  }) => {
    const page = await context.newPage()
    await page.goto('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
  })

  test('the session cookie is HttpOnly and hidden from page scripts', async ({
    page,
    context,
  }) => {
    await page.goto('/')
    const cookies = await context.cookies()
    const session = cookies.find((c) => c.name.endsWith('session_token'))
    expect(session, 'a session_token cookie is set').toBeDefined()
    expect(session?.httpOnly).toBe(true)
    expect(session?.sameSite).toBe('Lax')

    const visibleToScripts = await page.evaluate(() => document.cookie)
    expect(visibleToScripts).not.toContain('session_token')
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

  test('signing out in one tab sends the other tab to /login on its next visit to the same page', async ({
    page,
    context,
    agent,
  }) => {
    await signIn(page, agent)
    const otherTab = await context.newPage()
    await otherTab.goto('/')
    await expect(welcomeHeading(otherTab, agent)).toBeVisible()

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL('/login')

    // Navigating to the current URL re-runs the session loader.
    await otherTab.getByRole('link', { name: 'Helpdesk' }).click()
    await expect(otherTab).toHaveURL('/login')
  })

  test('signing out in one tab sends the other tab to /login on a full page load', async ({
    page,
    context,
    admin,
  }) => {
    await signIn(page, admin)
    const otherTab = await context.newPage()
    await otherTab.goto('/users')
    await expect(otherTab.getByRole('heading', { name: 'Users' })).toBeVisible()

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL('/login')

    await otherTab.reload()
    await expect(otherTab).toHaveURL('/login?redirectTo=%2Fusers')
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
