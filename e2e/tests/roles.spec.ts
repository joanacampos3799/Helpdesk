import type { MeBody } from './fixtures.js'
import {
  STORAGE_STATE,
  expect,
  submitLogin,
  test,
  welcomeHeading,
} from './fixtures.js'

test.describe('admin', () => {
  test.use({ storageState: STORAGE_STATE.admin })

  test('the admin can open /users from the nav, and the Users link is marked active', async ({
    page,
  }) => {
    await page.goto('/')
    const usersLink = page
      .getByRole('navigation')
      .getByRole('link', { name: 'Users' })
    await expect(usersLink).not.toHaveAttribute('aria-current', 'page')
    await usersLink.click()
    await expect(page).toHaveURL('/users')
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
    await expect(usersLink).toHaveAttribute('aria-current', 'page')
  })

  test('GET /api/me reports the admin role', async ({ page, admin }) => {
    const res = await page.request.get('/api/me')
    expect(res.status()).toBe(200)
    const body = (await res.json()) as MeBody
    expect(body.user).toMatchObject({
      email: admin.email.toLowerCase(),
      name: admin.name,
      role: 'admin',
    })
  })
})

test.describe('agent', () => {
  test.use({ storageState: STORAGE_STATE.agent })

  test('the agent does not see the Users link', async ({ page, agent }) => {
    await page.goto('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
    await expect(
      page.getByRole('navigation').getByRole('link', { name: 'Users' }),
    ).toHaveCount(0)
  })

  test('an agent who opens /users is sent to the home page', async ({
    page,
    agent,
  }) => {
    await page.goto('/users')
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Users' })).toHaveCount(0)
  })

  test('GET /api/me reports the agent role', async ({ page, agent }) => {
    const res = await page.request.get('/api/me')
    expect(res.status()).toBe(200)
    const body = (await res.json()) as MeBody
    expect(body.user).toMatchObject({
      email: agent.email.toLowerCase(),
      name: agent.name,
      role: 'agent',
    })
  })

  test('an agent cannot make themselves admin through update-user', async ({
    page,
    appOrigin,
  }) => {
    // Sent from the app's own origin, so Better Auth's origin check passes and
    // the request reaches the update itself.
    const res = await page.request.post('/api/auth/update-user', {
      headers: { origin: appOrigin },
      data: { role: 'admin' },
    })
    expect(res.status()).toBe(400)
    expect(await res.text()).toContain('role is not allowed to be set')

    const me = await page.request.get('/api/me')
    const body = (await me.json()) as MeBody
    expect(body.user.role).toBe('agent')
  })
})

test.describe('agent signing in', () => {
  test('an agent signing in with redirectTo=/users lands on the home page', async ({
    page,
    agent,
  }) => {
    // In-app navigation this time (the action's redirect), not a page load.
    await page.goto(`/login?redirectTo=${encodeURIComponent('/users')}`)
    await submitLogin(page, agent)
    await expect(page).toHaveURL('/')
    await expect(welcomeHeading(page, agent)).toBeVisible()
  })
})
