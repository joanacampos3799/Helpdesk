// Creates the first admin from SEED_EMAIL / SEED_PASSWORD / SEED_NAME.
// If a user with that email already exists, only makes sure they are an admin.
// Run with: bun run db:seed
import { Role } from '@helpdesk/shared'
import { auth, prisma } from './db.ts'
import { createCredentialUser } from './users.ts'

const email = process.env.SEED_EMAIL
const password = process.env.SEED_PASSWORD
const name = process.env.SEED_NAME ?? 'Admin'

if (!email || !password) {
  throw new Error('Set SEED_EMAIL and SEED_PASSWORD in server/.env.')
}

const existing = await prisma.user.findUnique({
  where: { email: email.toLowerCase() },
})

if (existing) {
  if (existing.role === Role.Admin) {
    console.log(`Admin ${email} already exists, nothing to do.`)
  } else {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: Role.Admin },
    })
    console.log(`User ${email} already existed; made them an admin.`)
  }
} else {
  // Public sign-up is disabled, so this goes through Better Auth's internal adapter.
  await createCredentialUser(auth, { email, password, name, role: Role.Admin })
  console.log(`Created admin ${email}.`)
}

await prisma.$disconnect()
