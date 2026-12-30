import { createPrisma } from '../prisma.ts'

const url = process.env.TEST_DATABASE_URL
if (!url) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Copy server/.env.test.example to server/.env.test and fill it in.',
  )
}
const name = new URL(url).pathname.slice(1)
if (!/^[a-z0-9_]+_unit$/.test(name)) {
  throw new Error(
    `Refusing to use database "${name}" for tests: the name must end in _unit (letters, digits and _ only).`,
  )
}

/** The server-test database (checked above: its name ends in `_unit`). */
export const testDatabaseUrl = url

/** Prisma client for the server-test database, shared by all test files. */
export const testDb = createPrisma(url)

/** Empties every table, so each test starts from a blank database. */
export async function resetTestDb() {
  await testDb.$executeRawUnsafe(
    'TRUNCATE TABLE "ticket_reply", "ticket", "session", "account", "verification", "user" RESTART IDENTITY CASCADE',
  )
}
