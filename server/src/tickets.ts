import {
  AssigneeFilter,
  Role,
  SenderType,
  UNCATEGORIZED,
} from '@helpdesk/shared'
import type {
  CreateReplyRequest,
  InboundEmail,
  TicketCategory,
  TicketDetail,
  TicketListItem,
  TicketListQuery,
  TicketReply,
  TicketsResponse,
  TicketStatus,
  UpdateTicketRequest,
} from '@helpdesk/shared'
import type { Prisma } from './generated/prisma/client.ts'
import type { Db } from './prisma.ts'

/** The signed-in user a request acts for. */
export interface CurrentUser {
  id: string
  role?: string | null
}

/** The 404 message of every ticket route (tickets and their replies). */
export const TICKET_NOT_FOUND = 'Ticket not found.'

const isAdmin = (user: CurrentUser) => user.role === Role.Admin

// Only the fields the API returns; the assignee's email and the rest of the
// user row stay on the server.
const ticketSelect = {
  id: true,
  subject: true,
  status: true,
  category: true,
  senderEmail: true,
  senderName: true,
  createdAt: true,
  updatedAt: true,
  assignedTo: { select: { id: true, name: true } },
} satisfies Prisma.TicketSelect

type TicketRow = Prisma.TicketGetPayload<{ select: typeof ticketSelect }>

function toTicketListItem(ticket: TicketRow): TicketListItem {
  return {
    id: ticket.id,
    subject: ticket.subject,
    // Same values as the Prisma enums (checked in enum-check.ts).
    status: ticket.status as TicketStatus,
    category: ticket.category as TicketCategory | null,
    senderEmail: ticket.senderEmail,
    senderName: ticket.senderName,
    assignedTo: ticket.assignedTo
      ? { id: ticket.assignedTo.id, name: ticket.assignedTo.name }
      : null,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
  }
}

function ticketWhere(
  query: TicketListQuery,
  user: CurrentUser,
): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {}
  if (query.status) where.status = query.status
  if (query.category) {
    where.category = query.category === UNCATEGORIZED ? null : query.category
  }
  if (query.assignee === AssigneeFilter.Me) where.assignedToId = user.id
  else if (query.assignee === AssigneeFilter.Unassigned) {
    where.assignedToId = null
  } else if (query.assignee) where.assignedToId = query.assignee
  if (query.q) {
    where.OR = [
      { subject: { contains: query.q, mode: 'insensitive' } },
      { senderEmail: { contains: query.q, mode: 'insensitive' } },
    ]
  }
  return where
}

function ticketOrderBy({
  sort,
  order,
}: TicketListQuery): Prisma.TicketOrderByWithRelationInput[] {
  const first: Prisma.TicketOrderByWithRelationInput =
    sort === 'category'
      ? // Uncategorized tickets go last in either direction.
        { category: { sort: order, nulls: 'last' } }
      : { [sort]: order }
  // The id breaks ties, so paging is stable.
  return sort === 'id' ? [first] : [first, { id: order }]
}

/** One page of tickets matching the query's filters, sorted. */
export async function listTickets(
  db: Db,
  query: TicketListQuery,
  user: CurrentUser,
): Promise<TicketsResponse> {
  const where = ticketWhere(query, user)
  const [tickets, total] = await db.$transaction([
    db.ticket.findMany({
      where,
      orderBy: ticketOrderBy(query),
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: ticketSelect,
    }),
    db.ticket.count({ where }),
  ])
  return {
    tickets: tickets.map(toTicketListItem),
    total,
    page: query.page,
    pageSize: query.pageSize,
  }
}

const replySelect = {
  id: true,
  senderType: true,
  body: true,
  bodyHtml: true,
  createdAt: true,
} satisfies Prisma.TicketReplySelect

type ReplyRow = Prisma.TicketReplyGetPayload<{ select: typeof replySelect }>

function toTicketReply(reply: ReplyRow): TicketReply {
  return {
    id: reply.id,
    // Same values as the Prisma enum (checked in enum-check.ts).
    senderType: reply.senderType as SenderType,
    body: reply.body,
    bodyHtml: reply.bodyHtml,
    createdAt: reply.createdAt.toISOString(),
  }
}

/** A ticket with its body and replies (oldest first), or null if there is none. */
export async function getTicket(
  db: Db,
  id: number,
): Promise<TicketDetail | null> {
  const ticket = await db.ticket.findUnique({
    where: { id },
    select: {
      ...ticketSelect,
      body: true,
      bodyHtml: true,
      replies: {
        // The id breaks ties between replies saved in the same millisecond.
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: replySelect,
      },
    },
  })
  if (!ticket) return null
  return {
    ...toTicketListItem(ticket),
    body: ticket.body,
    bodyHtml: ticket.bodyHtml,
    replies: ticket.replies.map(toTicketReply),
  }
}

/**
 * Adds a staff reply (`SenderType.Agent`, written in the app by an agent or
 * the admin) to a ticket and marks the ticket as updated. Returns the reply,
 * or null if there is no such ticket. (Student replies will be added by email
 * ingestion, with `SenderType.Student`.)
 */
export async function createReply(
  db: Db,
  ticketId: number,
  { body }: CreateReplyRequest,
): Promise<TicketReply | null> {
  return db.$transaction(async (tx) => {
    // Bumps updatedAt (the list sorts by it); none updated = no ticket.
    const { count } = await tx.ticket.updateMany({
      where: { id: ticketId },
      data: { updatedAt: new Date() },
    })
    if (count === 0) return null
    const reply = await tx.ticketReply.create({
      data: { ticketId, senderType: SenderType.Agent, body },
      select: replySelect,
    })
    return toTicketReply(reply)
  })
}

/**
 * Creates a new ticket from an inbound email: open, unassigned, with the
 * default category, or with none when `uncategorized` is set (the AI
 * classifies it afterwards; see `classifyTicket()`). Without a display name
 * the sender's address is used as the name. Returns the new ticket's id.
 */
export async function createTicketFromEmail(
  db: Db,
  email: InboundEmail,
  { uncategorized = false }: { uncategorized?: boolean } = {},
): Promise<number> {
  const senderEmail = email.from.toLowerCase()
  const ticket = await db.ticket.create({
    data: {
      subject: email.subject,
      senderEmail,
      senderName: email.fromName ?? senderEmail,
      body: email.body,
      bodyHtml: email.bodyHtml ?? null,
      ...(uncategorized ? { category: null } : {}),
    },
    select: { id: true },
  })
  return ticket.id
}

export type UpdateTicketResult =
  | { ok: true; ticket: TicketDetail }
  | {
      ok: false
      reason:
        | 'not-found'
        /** The user may not make this assignment. */
        | 'forbidden'
        /** The assignee doesn't exist, was deleted or isn't an agent. */
        | 'invalid-assignee'
        /** Someone else changed the assignment since it was read. */
        | 'conflict'
    }

/**
 * Whether `user` may change a ticket's assignee from `from` to `to`. The admin
 * may assign any agent; an agent may only take an unassigned ticket or give
 * back their own. (`updateTicket` checks that `to` is an agent.)
 */
export function canAssign(
  user: CurrentUser,
  from: string | null,
  to: string | null,
): boolean {
  if (isAdmin(user)) return true
  return (from === null && to === user.id) || (from === user.id && to === null)
}

/** Changes a ticket's status, category or assignee. */
export async function updateTicket(
  db: Db,
  id: number,
  changes: UpdateTicketRequest,
  user: CurrentUser,
): Promise<UpdateTicketResult> {
  const ticket = await db.ticket.findUnique({
    where: { id },
    select: { assignedToId: true },
  })
  if (!ticket) return { ok: false, reason: 'not-found' }

  const data: Prisma.TicketUncheckedUpdateManyInput = {}
  if (changes.status !== undefined) data.status = changes.status
  if (changes.category !== undefined) data.category = changes.category

  const reassigning =
    changes.assignedToId !== undefined &&
    changes.assignedToId !== ticket.assignedToId
  if (reassigning) {
    const to = changes.assignedToId ?? null
    if (!canAssign(user, ticket.assignedToId, to)) {
      return { ok: false, reason: 'forbidden' }
    }
    if (to !== null) {
      const assignee = await db.user.findUnique({
        where: { id: to },
        select: { deletedAt: true, role: true },
      })
      // Only agents handle tickets: not the admin, not a deleted user.
      if (!assignee || assignee.deletedAt || assignee.role === Role.Admin) {
        return { ok: false, reason: 'invalid-assignee' }
      }
    }
    data.assignedToId = to
  }

  // When reassigning, only update if the assignee is still the one checked
  // above, so two agents taking the same ticket can't both succeed.
  const { count } = await db.ticket.updateMany({
    where: {
      id,
      ...(reassigning && { assignedToId: ticket.assignedToId }),
    },
    data,
  })
  if (count === 0) {
    const exists = await db.ticket.count({ where: { id } })
    return { ok: false, reason: exists ? 'conflict' : 'not-found' }
  }

  const updated = await getTicket(db, id)
  if (!updated) return { ok: false, reason: 'not-found' }
  return { ok: true, ticket: updated }
}
