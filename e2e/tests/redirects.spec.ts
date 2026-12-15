import {
  STORAGE_STATE,
  expect,
  loginForm,
  submitLogin,
  test,
  welcomeHeading,
} from './fixtures.js'

test.describe('signed out', () => {
  test('visiting / goes to /login without a redirectTo', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL('/login')
    await expect(loginForm(page).title).toBeVisible()
  })

  test('visiting /users goes to /login?redirectTo=%2Fusers, and signing in as admin lands on /users', async ({
    page,
    admin,
  }) => {
    await page.goto('/users')
    await expect(page).toHaveURL('/login?redirectTo=%2Fusers')
    await submitLogin(page, admin)
    await expect(page).toHaveURL('/users')
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
  })

  test('redirectTo keeps the query string through sign-in', async ({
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

  test('an unknown route goes to /login', async ({ page }) => {
    await page.goto('/no-such-page')
    await expect(page).toHaveURL('/login')
  })

  test('GET /logout goes to /login', async ({ page }) => {
    await page.goto('/logout')
    await expect(page).toHaveURL('/login')
  })
})

test.describe('open redirects through redirectTo are neutralised', () => {
  const attempts = [
    '//evil.example',
    'https://evil.example',
    '/\\evil.example',
    'javascript:alert(document.domain)',
  ]

  for (const redirectTo of attempts) {
    test(`signing in with redirectTo=${redirectTo} stays on the app's home page`, async ({
      page,
      admin,
      appOrigin,
    }) => {
      await page.goto(`/login?redirectTo=${encodeURIComponent(redirectTo)}`)
      await submitLogin(page, admin)
      await expect(page).toHaveURL(
        (url) => url.origin === appOrigin && url.pathname === '/',
      )
      await expect(welcomeHeading(page, admin)).toBeVisible()
    })
  }
})

test.describe('signed in', () => {
  test.use({ storageState: STORAGE_STATE.agent })

  test('an unknown route goes to the home page', async ({ page, agent }) => {
    await page.goto('/no-such-page')
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
  })

  // The /logout route only signs out on POST (the nav's Sign out button);
  // its GET loader just redirects home.
  test('GET /logout goes home and does not sign the user out', async ({
    page,
    agent,
  }) => {
    await page.goto('/logout')
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
    const me = await page.request.get('/api/me')
    expect(me.status()).toBe(200)
  })
})
