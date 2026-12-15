import { STORAGE_STATE, signIn, test as setup, testUser } from './fixtures.js'
import type { TestRole } from './fixtures.js'

// Signs in once per role through the login page and saves the session, so
// tests that only need a signed-in user start from it. Tests that sign out
// must sign in themselves (signIn), because signing out ends the session in
// the database for every test that shares it.
for (const role of ['admin', 'agent'] satisfies TestRole[]) {
  setup(`sign in as the ${role}`, async ({ page }) => {
    await signIn(page, testUser(role))
    await page.context().storageState({ path: STORAGE_STATE[role] })
  })
}
