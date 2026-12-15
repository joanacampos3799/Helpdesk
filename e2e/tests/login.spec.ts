import {
  STORAGE_STATE,
  expect,
  loginForm,
  submitLogin,
  test,
  uniqueEmail,
  welcomeHeading,
} from './fixtures.js'

const EMAIL_ERROR = 'Enter a valid email address.'
const PASSWORD_ERROR = 'Enter your password.'
const INVALID_CREDENTIALS = 'Invalid email or password.'

test.describe('login page', () => {
  test('shows the sign-in card with email, password and a Sign in button', async ({
    page,
  }) => {
    await page.goto('/login')
    const form = loginForm(page)
    await expect(form.title).toBeVisible()
    await expect(
      page.getByText('Use the email and password your admin gave you.'),
    ).toBeVisible()
    await expect(form.email).toBeVisible()
    await expect(form.email).toHaveAttribute('type', 'email')
    await expect(form.password).toBeVisible()
    await expect(form.password).toHaveAttribute('type', 'password')
    await expect(form.submit).toBeEnabled()
  })
})

test.describe('login form validation', () => {
  // Invalid input must be stopped in the browser: no sign-in request is sent.
  let signInRequests: string[] = []

  test.beforeEach(async ({ page }) => {
    signInRequests = []
    page.on('request', (request) => {
      if (request.url().includes('/api/auth/sign-in')) {
        signInRequests.push(request.url())
      }
    })
    await page.goto('/login')
  })

  test.afterEach(() => {
    expect(signInRequests, 'no sign-in request is sent').toEqual([])
  })

  test('submitting an empty form shows both field errors and stays on /login', async ({
    page,
  }) => {
    const form = loginForm(page)
    await form.submit.click()
    await expect(page.getByText(EMAIL_ERROR)).toBeVisible()
    await expect(page.getByText(PASSWORD_ERROR)).toBeVisible()
    await expect(form.email).toHaveAttribute('aria-invalid', 'true')
    await expect(form.password).toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL('/login')
  })

  test('an email without a domain shows only the email error', async ({
    page,
  }) => {
    await submitLogin(page, { email: 'not-an-email', password: 'whatever' })
    await expect(page.getByText(EMAIL_ERROR)).toBeVisible()
    await expect(page.getByText(PASSWORD_ERROR)).toBeHidden()
    await expect(page).toHaveURL('/login')
  })

  test('an empty password shows only the password error', async ({ page }) => {
    await submitLogin(page, { email: 'someone@example.com', password: '' })
    await expect(page.getByText(PASSWORD_ERROR)).toBeVisible()
    await expect(page.getByText(EMAIL_ERROR)).toBeHidden()
    await expect(page).toHaveURL('/login')
  })
})

test.describe('failed sign-in', () => {
  test('a wrong password shows "Invalid email or password." and stays on /login', async ({
    page,
    admin,
  }) => {
    await page.goto('/login')
    await submitLogin(page, { email: admin.email, password: 'wrong-password' })
    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'Could not sign in' })
    await expect(alert).toContainText(INVALID_CREDENTIALS)
    await expect(page).toHaveURL('/login')
  })

  test('an unknown email shows the same message as a wrong password', async ({
    page,
  }) => {
    await page.goto('/login')
    await submitLogin(page, {
      email: uniqueEmail(),
      password: 'some-password',
    })
    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'Could not sign in' })
    await expect(alert).toContainText(INVALID_CREDENTIALS)
    await expect(page).toHaveURL('/login')
  })
})

test.describe('successful sign-in', () => {
  test('the admin lands on the home page with their name and the Users link', async ({
    page,
    admin,
  }) => {
    await page.goto('/login')
    await submitLogin(page, admin)
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, admin)).toBeVisible()
    const nav = page.getByRole('navigation')
    await expect(nav.getByText(admin.name, { exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Users' })).toBeVisible()
    await expect(nav.getByRole('button', { name: 'Sign out' })).toBeVisible()
  })

  test('the agent lands on the home page with their name and no Users link', async ({
    page,
    agent,
  }) => {
    await page.goto('/login')
    await submitLogin(page, agent)
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
    const nav = page.getByRole('navigation')
    await expect(nav.getByText(agent.name, { exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Users' })).toHaveCount(0)
  })

  // Better Auth lowercases the email both when creating users and when
  // looking them up at sign-in.
  test('the email is case-insensitive', async ({ page, admin }) => {
    await page.goto('/login')
    await submitLogin(page, {
      email: admin.email.toUpperCase(),
      password: admin.password,
    })
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, admin)).toBeVisible()
  })
})

test.describe('login page while signed in', () => {
  test.use({ storageState: STORAGE_STATE.admin })

  test('/login sends a signed-in user to the home page', async ({
    page,
    admin,
  }) => {
    await page.goto('/login')
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, admin)).toBeVisible()
  })

  test('/login?redirectTo= sends a signed-in user to that page', async ({
    page,
  }) => {
    await page.goto(`/login?redirectTo=${encodeURIComponent('/users')}`)
    await expect(page).toHaveURL('/users')
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
  })

  test('/login with an off-site redirectTo sends a signed-in user home', async ({
    page,
    appOrigin,
  }) => {
    await page.goto(
      `/login?redirectTo=${encodeURIComponent('//evil.example/')}`,
    )
    await expect(page).toHaveURL(
      (url) => url.origin === appOrigin && url.pathname === '/',
    )
  })
})
