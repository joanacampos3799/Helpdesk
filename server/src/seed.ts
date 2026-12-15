// Creates the one admin from SEED_EMAIL / SEED_PASSWORD / SEED_NAME.
// There is only ever one admin:
// - an admin with SEED_EMAIL already exists: nothing to do;
// - another user is already the admin: refuses, changes nothing, exits 1;
// - no admin yet: promotes the SEED_EMAIL user if they exist, else creates them.
// Run with: bun run db:seed
import { Role } from '@helpdesk/shared'
import { auth, prisma } from './db.ts'
import { createCredentialUser } from './users.ts'

const email = process.env.SEED_EMAIL?.toLowerCase()
const password = process.env.SEED_PASSWORD
const name = process.env.SEED_NAME ?? 'Admin'

if (!email || !password) {
  throw new Error('Set SEED_EMAIL and SEED_PASSWORD in server/.env.')
}

const admin = await prisma.user.findFirst({ where: { role: Role.Admin } })

if (admin && admin.email === email) {
  console.log(`Admin ${email} already exists, nothing to do.`)
} else if (admin) {
  // E.g. the admin changed their email in the app, or SEED_EMAIL changed.
  console.error(
    `Refusing to seed: ${admin.email} is already the admin, and there can ` +
      `only be one. Nothing was changed. To keep that admin, set SEED_EMAIL ` +
      `to ${admin.email}.`,
  )
  process.exitCode = 1
} else {
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: Role.Admin },
    })
    console.log(`User ${email} already existed; made them the admin.`)
  } else {
    // Public sign-up is disabled, so this goes through Better Auth's internal adapter.
    await createCredentialUser(auth, {
      email,
      password,
      name,
      role: Role.Admin,
    })
    console.log(`Created admin ${email}.`)
  }
}

await prisma.$disconnect()
