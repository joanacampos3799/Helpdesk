// Prisma CLI configuration. Run Prisma through Bun (`bun --bun prisma ...`,
// as the package scripts do) so DATABASE_URL is loaded from server/.env.
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Not env('DATABASE_URL'): that throws when the variable is missing, which
    // would break `prisma generate` (run on every `bun install`) without a .env.
    // Commands that connect to the database still fail clearly if it is unset.
    url: process.env.DATABASE_URL ?? '',
  },
})
