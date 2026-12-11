import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.ts'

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

export async function checkDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`
}
