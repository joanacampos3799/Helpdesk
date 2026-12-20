// Resets the end-to-end test database: drops it, re-applies all migrations,
// seeds the first admin, adds one agent for the e2e tests and the sample
// tickets. Run by Playwright before it starts the test API:
//   bun run e2e:reset   (from server/, loads server/.env.e2e only)
//
// Refuses to run unless the database name ends in `_test`, so it can never
// wipe the development database by mistake.
import { Role } from '@helpdesk/shared'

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

// The agent the e2e tests sign in as. Checked before anything is wiped.
const agent = {
  email: process.env.E2E_AGENT_EMAIL,
  password: process.env.E2E_AGENT_PASSWORD,
  name: process.env.E2E_AGENT_NAME,
}
if (!agent.email || !agent.password || !agent.name) {
  throw new Error(
    'Set E2E_AGENT_EMAIL, E2E_AGENT_PASSWORD and E2E_AGENT_NAME in server/.env.e2e (see server/.env.e2e.example).',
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

// Imported only now, after the checks above and the reset.
const { auth, prisma } = await import('./db.ts')
const { createCredentialUser } = await import('./users.ts')
await createCredentialUser(auth, {
  email: agent.email,
  password: agent.password,
  name: agent.name,
  role: Role.Agent,
})
console.log(`Created agent ${agent.email}.`)
const { seedTickets } = await import('./seed-tickets.ts')
console.log(`Created ${await seedTickets(prisma)} sample tickets.`)
await prisma.$disconnect()
