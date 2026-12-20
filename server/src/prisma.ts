import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.ts'

export type Db = PrismaClient

/**
 * A Prisma client for the given database: the app's (`db.ts`) or a test
 * database. Kept apart from `db.ts`, which connects to DATABASE_URL as soon as
 * it is imported.
 */
export function createPrisma(connectionString: string): Db {
  const adapter = new PrismaPg({
    connectionString,
    // Fail fast instead of waiting forever when the database is unreachable.
    connectionTimeoutMillis: 5_000,
  })
  return new PrismaClient({ adapter })
}
