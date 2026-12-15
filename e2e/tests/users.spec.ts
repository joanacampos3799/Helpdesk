import type { Page } from '@playwright/test'
import type { TestUser } from './fixtures.js'
import {
  STORAGE_STATE,
  expect,
  expectSignInRefused,
  loginForm,
  newUserData,
  signIn,
  test,
} from './fixtures.js'

// The admin's user management on /users: list, create, edit and delete.
// Happy paths only. Every test that changes data creates its own users, so the
// seeded admin and agent stay as they are for the other spec files.
test.use({ storageState: STORAGE_STATE.admin })

/** The table row of the user with this (unique) email. */
function userRow(page: Page, email: string) {
  return page.getByRole('row').filter({ hasText: email })
}

/** The "N users" / "1 user" line under the heading. */
function userCount(page: Page) {
  return page.getByText(/^\d+ users?$/)
}

async function readUserCount(page: Page): Promise<number> {
  const text = await userCount(page).textContent()
  return Number.parseInt(text ?? '', 10)
}

async function openUsersPage(page: Page) {
  await page.goto('/users')
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
}

/** Creates an agent through the Create user dialog and waits for its row. */
async function createUser(page: Page, user: TestUser) {
  await page.getByRole('button', { name: 'Create user' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create user' })
  await dialog.getByLabel('Name').fill(user.name)
  await dialog.getByLabel('Email').fill(user.email)
  await dialog.getByLabel('Password').fill(user.password)
  await dialog.getByRole('button', { name: 'Create user' }).click()
  await expect(dialog).toBeHidden()
  await expect(userRow(page, user.email)).toBeVisible()
}

/** Opens the Edit user dialog from the row of `user`. */
async function openEditDialog(page: Page, user: TestUser) {
  await userRow(page, user.email)
    .getByRole('button', { name: `Edit ${user.name}`, exact: true })
    .click()
  return page.getByRole('dialog', { name: 'Edit user' })
}

test('the admin sees every user, with the seeded admin marked "(you)"', async ({
  page,
  admin,
  agent,
}) => {
  await openUsersPage(page)

  const table = page.getByRole('table')
  for (const column of ['Name', 'Email', 'Role', 'Created', 'Actions']) {
    await expect(
      table.getByRole('columnheader', { name: column, exact: true }),
    ).toBeAttached()
  }

  const adminRow = userRow(page, admin.email.toLowerCase())
  await expect(adminRow).toContainText(`${admin.name} (you)`)
  await expect(adminRow).toContainText('Admin')
  await expect(
    adminRow.getByRole('button', { name: `Edit ${admin.name}`, exact: true }),
  ).toBeVisible()
  // The admin can't be deleted, so their row has no delete button.
  await expect(
    adminRow.getByRole('button', { name: `Delete ${admin.name}` }),
  ).toHaveCount(0)

  const agentRow = userRow(page, agent.email.toLowerCase())
  await expect(agentRow).toContainText(agent.name)
  await expect(agentRow).not.toContainText('(you)')
  await expect(agentRow).toContainText('Agent')
  await expect(
    agentRow.getByRole('button', { name: `Delete ${agent.name}`, exact: true }),
  ).toBeVisible()

  // The count matches the rows in the table (all but the header row).
  const bodyRows = (await table.getByRole('row').count()) - 1
  expect(bodyRows).toBeGreaterThanOrEqual(2)
  await expect(userCount(page)).toHaveText(`${bodyRows} users`)
})

test('the admin creates an agent, who can then sign in', async ({
  page,
  otherPage,
}) => {
  const user = newUserData('created')
  await openUsersPage(page)
  const before = await readUserCount(page)

  await page.getByRole('button', { name: 'Create user' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create user' })
  await expect(dialog.getByLabel('Name')).toHaveValue('')
  await dialog.getByLabel('Name').fill(user.name)
  await dialog.getByLabel('Email').fill(user.email)
  await dialog.getByLabel('Password').fill(user.password)
  await dialog.getByRole('button', { name: 'Create user' }).click()

  await expect(dialog).toBeHidden()
  const row = userRow(page, user.email)
  await expect(row).toContainText(user.name)
  await expect(row).toContainText('Agent')
  await expect(userCount(page)).toHaveText(`${before + 1} users`)

  await signIn(otherPage, user)
})

test('the admin changes a user’s name and email, keeping their password', async ({
  page,
  otherPage,
}) => {
  const user = newUserData('renamed')
  const changed = newUserData('renamed')
  await openUsersPage(page)
  await createUser(page, user)

  const dialog = await openEditDialog(page, user)
  await expect(dialog.getByLabel('Name')).toHaveValue(user.name)
  await expect(dialog.getByLabel('Email')).toHaveValue(user.email)
  await expect(dialog.getByLabel('Password')).toHaveValue('')
  await expect(
    dialog.getByText('Leave empty to keep the current password.'),
  ).toBeVisible()

  await dialog.getByLabel('Name').fill(changed.name)
  await dialog.getByLabel('Email').fill(changed.email)
  await dialog.getByRole('button', { name: 'Save changes' }).click()

  await expect(dialog).toBeHidden()
  await expect(userRow(page, user.email)).toHaveCount(0)
  const row = userRow(page, changed.email)
  await expect(row).toContainText(changed.name)
  await expect(row).toContainText('Agent')

  // New email, old password.
  await signIn(otherPage, {
    name: changed.name,
    email: changed.email,
    password: user.password,
  })
})

test('the admin sets a new password: the user signs in with it and their old session ends', async ({
  page,
  otherPage,
}) => {
  const user = newUserData('repassword')
  const newPassword = `new-${newUserData().password}`
  await openUsersPage(page)
  await createUser(page, user)
  // The user is signed in elsewhere before the change.
  await signIn(otherPage, user)

  const dialog = await openEditDialog(page, user)
  await dialog.getByLabel('Password').fill(newPassword)
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  await expect(userRow(page, user.email)).toContainText(user.name)

  // Their existing session was signed out.
  await otherPage.reload()
  await expect(otherPage).toHaveURL(/\/login/)
  await expect(loginForm(otherPage).title).toBeVisible()

  await expectSignInRefused(otherPage, user)
  await signIn(otherPage, { ...user, password: newPassword })
})

test('the admin deletes an agent after confirming, and they can no longer sign in', async ({
  page,
  otherPage,
}) => {
  const user = newUserData('deleted')
  await openUsersPage(page)
  await createUser(page, user)
  const before = await readUserCount(page)

  await userRow(page, user.email)
    .getByRole('button', { name: `Delete ${user.name}`, exact: true })
    .click()
  const dialog = page.getByRole('alertdialog', { name: 'Delete user' })
  await expect(dialog).toContainText(`Delete ${user.name} (${user.email})?`)
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()

  await expect(dialog).toBeHidden()
  await expect(userRow(page, user.email)).toHaveCount(0)
  await expect(userCount(page)).toHaveText(
    before - 1 === 1 ? '1 user' : `${before - 1} users`,
  )

  await expectSignInRefused(otherPage, user)
})

test('a deleted user’s email can be used for a new user', async ({
  page,
  otherPage,
}) => {
  const original = newUserData('reused')
  await openUsersPage(page)
  await createUser(page, original)

  await userRow(page, original.email)
    .getByRole('button', { name: `Delete ${original.name}`, exact: true })
    .click()
  const dialog = page.getByRole('alertdialog', { name: 'Delete user' })
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(userRow(page, original.email)).toHaveCount(0)

  const replacement = {
    ...newUserData('reused'),
    email: original.email,
  }
  await createUser(page, replacement)
  await expect(userRow(page, original.email)).toHaveCount(1)
  await expect(userRow(page, original.email)).toContainText(replacement.name)

  await signIn(otherPage, replacement)
})
