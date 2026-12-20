// Preloaded by `bun test` (bunfig.toml): gets the server-test database ready
// before any test file runs. Creates it if missing and applies migrations.
//
// The database comes from TEST_DATABASE_URL (server/.env.test, which bun test
// loads), never DATABASE_URL, and its name must end in `_unit`, so the tests
// can't empty the development database by mistake.
import { SQL } from 'bun'
import { testDatabaseUrl } from './db.ts'

const url = new URL(testDatabaseUrl)
const name = url.pathname.slice(1)

// Connect to template1 (always present; this server has no `postgres`
// database) to create the test database if it doesn't exist.
const adminUrl = new URL(url)
adminUrl.pathname = '/template1'
const admin = new SQL(adminUrl.toString())
try {
  const [existing] =
    await admin`SELECT 1 FROM pg_database WHERE datname = ${name}`
  if (!existing) {
    // Identifiers can't be parameters; the name was checked in db.ts.
    await admin.unsafe(`CREATE DATABASE "${name}"`)
    console.log(`Created test database "${name}".`)
  }
} finally {
  await admin.close()
}

// `migrate deploy` only applies pending migrations (never resets anything).
const child = Bun.spawn(
  [process.execPath, '--bun', 'prisma', 'migrate', 'deploy'],
  {
    cwd: `${import.meta.dir}/../..`,
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    stdout: 'ignore',
    stderr: 'inherit',
  },
)
if ((await child.exited) !== 0) {
  throw new Error(`Could not apply migrations to test database "${name}".`)
}
