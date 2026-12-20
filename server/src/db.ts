import { prismaAdapter } from 'better-auth/adapters/prisma'
import { createAuth } from './auth.ts'
import { createPrisma } from './prisma.ts'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error(
    'DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.',
  )
}

export const prisma = createPrisma(connectionString)

// Also the config file for the Better Auth CLI, which looks for an exported `auth`.
export const auth = createAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
})

export async function checkDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`
}
