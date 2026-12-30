// Compile-time check that the enums in @helpdesk/shared have exactly the same
// values as the Prisma enums in schema.prisma. Prisma returns plain string
// unions, which TypeScript won't assign to a shared enum, so the server casts
// them (e.g. `ticket.status as TicketStatus`). This file is what makes those
// casts safe: if a value is added, renamed or removed on one side only,
// `bun run typecheck` fails here.
import type {
  Role,
  SenderType,
  TicketCategory,
  TicketStatus,
} from '@helpdesk/shared'
import type * as Db from './generated/prisma/enums.ts'

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false

export const enumsMatchPrisma: [
  Same<`${Role}`, Db.Role>,
  Same<`${TicketStatus}`, Db.TicketStatus>,
  Same<`${TicketCategory}`, Db.TicketCategory>,
  Same<`${SenderType}`, Db.SenderType>,
] = [true, true, true, true]
