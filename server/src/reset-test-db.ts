// Resets the end-to-end test database: drops it, re-applies all migrations and
// seeds the first admin. Run by Playwright before it starts the test API:
//   bun run e2e:reset   (from server/, loads server/.env.e2e only)
//
// Refuses to run unless the database name ends in `_test`, so it can never
// wipe the development database by mistake.

const url = process.env.DATABASE_URL
if (!url) {
  throw new Error(
    'DATABASE_URL is not set. Copy server/.env.e2e.example to server/.env.e2e.',
  )
}

const databaseName = new URL(url).pathname.slice(1)
if (!databaseName.endsWith('_test')) {
  throw new Error(
    `Refusing to reset database "${databaseName}": the end-to-end database name must end in _test.`,
  )
}

async function run(command: string[]) {
  // Children inherit this process's environment (DATABASE_URL, SEED_*...).
  const child = Bun.spawn(command, { stdout: 'inherit', stderr: 'inherit' })
  const code = await child.exited
  if (code !== 0) throw new Error(`${command.join(' ')} exited with ${code}`)
}

console.log(`Resetting test database "${databaseName}"...`)
// Drops and recreates the database (creating it if missing) and applies all
// migrations. Prisma 7 no longer seeds on reset, so the seed runs next.
await run([process.execPath, '--bun', 'prisma', 'migrate', 'reset', '--force'])
await run([process.execPath, 'src/seed.ts'])
