import { PrismaPg } from '@prisma/adapter-pg'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { PrismaClient } from './generated/prisma/client.ts'
import { createAuth } from './auth.ts'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error(
    'DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.',
  )
}

const adapter = new PrismaPg({
  connectionString,
  // Fail fast instead of waiting forever when the database is unreachable.
  connectionTimeoutMillis: 5_000,
})

export const prisma = new PrismaClient({ adapter })

// Also the config file for the Better Auth CLI, which looks for an exported `auth`.
export const auth = createAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
})

export async function checkDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`
}
