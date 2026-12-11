// Creates the first user from SEED_EMAIL / SEED_PASSWORD / SEED_NAME.
// Does nothing if a user with that email already exists.
// Run with: bun run db:seed
import { auth, prisma } from './db.ts'

const email = process.env.SEED_EMAIL
const password = process.env.SEED_PASSWORD
const name = process.env.SEED_NAME ?? 'Admin'

if (!email || !password) {
  throw new Error('Set SEED_EMAIL and SEED_PASSWORD in server/.env.')
}

// Public sign-up is disabled, so create the user through Better Auth's
// internal adapter, the same way its sign-up route does.
const ctx = await auth.$context
const existing = await ctx.internalAdapter.findUserByEmail(email)

if (existing) {
  console.log(`User ${email} already exists, nothing to do.`)
} else {
  const hash = await ctx.password.hash(password)
  const user = await ctx.internalAdapter.createUser(
    { email, name, emailVerified: true },
    { method: 'email-password' },
  )
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: hash,
  })
  console.log(`Created user ${email}.`)
}

await prisma.$disconnect()
