import { STORAGE_STATE, expect, newUserData, signIn, test } from './fixtures.js'

// One "the pieces connect" test for user management: the dialog, the route
// action, the API and a real sign-in by the new user. What the page shows and
// sends is covered by the component tests (client/src/pages/users/), and
// edit, password change, delete and email reuse by the server tests
// (server/src/app.test.ts).
test.use({ storageState: STORAGE_STATE.admin })

test('the admin creates an agent, who can then sign in', async ({
  page,
  otherPage,
}) => {
  const user = newUserData('created')
  await page.goto('/users')

  await page.getByRole('button', { name: 'Create user' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create user' })
  await dialog.getByLabel('Name').fill(user.name)
  await dialog.getByLabel('Email').fill(user.email)
  await dialog.getByLabel('Password').fill(user.password)
  await dialog.getByRole('button', { name: 'Create user' }).click()

  await expect(dialog).toBeHidden()
  const row = page.getByRole('row').filter({ hasText: user.email })
  await expect(row).toContainText(user.name)
  await expect(row).toContainText('Agent')

  await signIn(otherPage, user)
})
