// Types and validation schemas shared by the client and the server.

import * as z from 'zod'

export interface HealthResponse {
  status: 'ok' | 'error'
  database: 'ok' | 'unreachable'
  timestamp: string
}

/**
 * User roles. Same values as the `Role` enum in the Prisma schema.
 * A string enum, so the values are ordinary strings in JSON.
 */
export enum Role {
  Admin = 'admin',
  Agent = 'agent',
}

/** GET /api/me: the logged-in user. */
export interface MeResponse {
  user: {
    id: string
    name: string
    email: string
    role: Role
  }
}

/** One user in the admin's user list. */
export interface UserListItem {
  id: string
  name: string
  email: string
  role: Role
  /** ISO 8601 timestamp. */
  createdAt: string
}

/** GET /api/users (admin only): every user, sorted by name. */
export interface UsersResponse {
  users: UserListItem[]
}

/**
 * Most characters a password may have: Better Auth's default
 * `maxPasswordLength`, which its own sign-in and password routes enforce.
 */
export const PASSWORD_MAX_LENGTH = 128

// User fields, shared by the create and edit schemas so their rules match.
const nameSchema = z
  .string()
  .trim()
  .min(3, 'Name must be at least 3 characters.')
  .max(100, 'Name must be at most 100 characters.')

// 254: the longest address that SMTP can deliver.
const emailSchema = z
  .email('Enter a valid email address.')
  .max(254, 'Email must be at most 254 characters.')

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(
    PASSWORD_MAX_LENGTH,
    `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`,
  )

/**
 * POST /api/users (admin only) body: a new agent. The client form and the
 * server both validate with this schema, so the rules can't drift apart.
 */
export const createUserSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
})

export type CreateUserRequest = z.infer<typeof createUserSchema>

/** POST /api/users (admin only): the user just created. */
export interface CreateUserResponse {
  user: UserListItem
}

/**
 * PATCH /api/users/:id (admin only) body. An empty or missing password keeps
 * the current one; a new one replaces it and ends the user's sessions.
 */
export const updateUserSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema.or(z.literal('')).optional(),
})

export type UpdateUserRequest = z.infer<typeof updateUserSchema>

/** PATCH /api/users/:id (admin only): the user after the change. */
export interface UpdateUserResponse {
  user: UserListItem
}

export interface ApiError {
  error: string
}

// ---------------------------------------------------------------------------
// Tickets. Values match the Prisma enums in server/prisma/schema.prisma.
// ---------------------------------------------------------------------------

export enum TicketStatus {
  /** From email, waiting for the AI to try to answer it. */
  New = 'new',
  /** The AI is trying to answer it from the knowledge base. */
  Processing = 'processing',
  Open = 'open',
  Resolved = 'resolved',
  Closed = 'closed',
}

/**
 * The statuses agents set and filter by. `New` and `Processing` are the AI's:
 * only the auto-resolve job sets them, and the ticket list leaves them out.
 */
export const AGENT_TICKET_STATUSES = [
  TicketStatus.Open,
  TicketStatus.Resolved,
  TicketStatus.Closed,
] as const

/** A status an agent may set or filter by. */
export type AgentTicketStatus = (typeof AGENT_TICKET_STATUSES)[number]

export const ticketStatusLabels: Record<TicketStatus, string> = {
  [TicketStatus.New]: 'New',
  [TicketStatus.Processing]: 'Processing',
  [TicketStatus.Open]: 'Open',
  [TicketStatus.Resolved]: 'Resolved',
  [TicketStatus.Closed]: 'Closed',
}

export enum TicketCategory {
  GeneralQuestion = 'general_question',
  TechnicalQuestion = 'technical_question',
  RefundRequest = 'refund_request',
}

export const ticketCategoryLabels: Record<TicketCategory, string> = {
  [TicketCategory.GeneralQuestion]: 'General Question',
  [TicketCategory.TechnicalQuestion]: 'Technical Question',
  [TicketCategory.RefundRequest]: 'Refund Request',
}

/** Only the agent statuses: the AI's can't be set or filtered by. */
const ticketStatusSchema = z.enum(AGENT_TICKET_STATUSES)

const ticketCategorySchema = z.enum(TicketCategory)

/** `category` filter value for tickets without a category. */
export const UNCATEGORIZED = 'none'

/** `assignee` filter values besides a user id. */
export enum AssigneeFilter {
  Me = 'me',
  Unassigned = 'unassigned',
}

export const TICKET_SORT_FIELDS = [
  'id',
  'subject',
  'status',
  'category',
  'createdAt',
  'updatedAt',
] as const

export type TicketSortField = (typeof TICKET_SORT_FIELDS)[number]

export const TICKET_PAGE_SIZE_MAX = 100

/** Tickets per page when none is given. */
export const TICKET_PAGE_SIZE_DEFAULT = 10

/** The page sizes the ticket list offers (the API accepts any up to the max). */
export const TICKET_PAGE_SIZES = [10, 25, 50, TICKET_PAGE_SIZE_MAX] as const

/** An empty string (e.g. `?q=`) counts as not given. */
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value)

/**
 * GET /api/tickets query (all values arrive as strings). The client parses its
 * URL with it too, so the page and the API agree on defaults.
 */
export const ticketListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(TICKET_PAGE_SIZE_MAX)
    .default(TICKET_PAGE_SIZE_DEFAULT),
  status: z.preprocess(emptyToUndefined, ticketStatusSchema.optional()),
  category: z.preprocess(
    emptyToUndefined,
    z.union([ticketCategorySchema, z.literal(UNCATEGORIZED)]).optional(),
  ),
  /** `me`, `unassigned` or a user id. */
  assignee: z.preprocess(emptyToUndefined, z.string().max(100).optional()),
  /** Searches subject and sender email. */
  q: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    z.preprocess(emptyToUndefined, z.string().max(200).optional()),
  ),
  sort: z.enum(TICKET_SORT_FIELDS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

export type TicketListQuery = z.infer<typeof ticketListQuerySchema>

/** A user a ticket is assigned to. */
export interface TicketAssignee {
  id: string
  name: string
}

/** One row of the ticket list. Dates are ISO 8601. */
export interface TicketListItem {
  /** Also the ticket number shown as "#123". */
  id: number
  subject: string
  /** Never `New` or `Processing`: the API leaves out tickets the AI has. */
  status: AgentTicketStatus
  category: TicketCategory | null
  senderEmail: string
  senderName: string
  assignedTo: TicketAssignee | null
  createdAt: string
  updatedAt: string
}

/** GET /api/tickets: one page of tickets and the total that match. */
export interface TicketsResponse {
  tickets: TicketListItem[]
  total: number
  page: number
  pageSize: number
}

/**
 * Who wrote a ticket reply. Same values as the `SenderType` enum in the
 * Prisma schema.
 */
export enum SenderType {
  /** Staff (an agent or the admin), in the app. */
  Agent = 'agent',
  /** The student who sent the ticket, by email. */
  Student = 'student',
  /** The AI, answering a new ticket from the knowledge base. */
  Ai = 'ai',
}

/** One reply in a ticket's thread. */
export interface TicketReply {
  id: number
  senderType: SenderType
  /** Plain text. */
  body: string
  /**
   * The HTML version of a student's email reply, if it had one; always null
   * for agent replies. Untrusted: render only through the client's SafeHtml.
   */
  bodyHtml: string | null
  /** ISO 8601. */
  createdAt: string
}

/** A ticket with the email it came from and its replies. */
export interface TicketDetail extends TicketListItem {
  /** Plain text. */
  body: string
  /** The email's HTML version, if it had one. Untrusted: render only through the client's SafeHtml. */
  bodyHtml: string | null
  /** Oldest first. */
  replies: TicketReply[]
}

/** GET and PATCH /api/tickets/:id. */
export interface TicketResponse {
  ticket: TicketDetail
}

/**
 * PATCH /api/tickets/:id body. `null` clears the category or unassigns.
 * Agents may only assign a ticket to themselves (if unassigned) or unassign
 * their own; the admin may assign anyone.
 */
export const updateTicketSchema = z
  .object({
    status: ticketStatusSchema.optional(),
    category: ticketCategorySchema.nullable().optional(),
    assignedToId: z.string().min(1).max(100).nullable().optional(),
  })
  .refine(
    (changes) =>
      changes.status !== undefined ||
      changes.category !== undefined ||
      changes.assignedToId !== undefined,
    { message: 'Nothing to change.' },
  )

export type UpdateTicketRequest = z.infer<typeof updateTicketSchema>

/** Most characters a reply may have. */
export const REPLY_MAX_LENGTH = 10_000

/**
 * POST /api/tickets/:id/replies body. The reply form and the server validate
 * with it. Surrounding whitespace is trimmed.
 */
export const createReplySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write a reply.')
    .max(
      REPLY_MAX_LENGTH,
      `Reply must be at most ${REPLY_MAX_LENGTH} characters.`,
    ),
})

export type CreateReplyRequest = z.infer<typeof createReplySchema>

/** POST /api/tickets/:id/replies: the reply just saved. */
export interface CreateReplyResponse {
  reply: TicketReply
}

/**
 * POST /api/tickets/:id/replies/polish body: the agent's draft, checked with
 * the same rules as a reply (`createReplySchema`). Nothing is saved.
 */
export type PolishReplyRequest = CreateReplyRequest

/** POST /api/tickets/:id/replies/polish: the improved draft. */
export interface PolishReplyResponse {
  body: string
}

/** What a reply is about, given to the AI as context when polishing it. */
export interface PolishContext {
  subject: string
  /** The student's display name, so the greeting can use it. */
  senderName: string
  /** The student's message (plain text). */
  message: string
  /** The signed-in agent's name, used to sign the polished reply. */
  agentName: string
}

/** Most characters an AI summary of a ticket may have. */
export const SUMMARY_MAX_LENGTH = 2_000

/**
 * POST /api/tickets/:id/summary: an AI summary of the ticket and its
 * replies, made anew on every request. Nothing is saved.
 */
export interface TicketSummaryResponse {
  /** Plain text. */
  summary: string
}

/**
 * Id of the AI agent: the user (named "AI", created by `bun run db:seed:ai`)
 * that new tickets are assigned to while the AI tries to auto-resolve them.
 * Nobody can sign in as it, assign tickets to it, or edit or delete it.
 */
export const AI_AGENT_ID = 'ai-agent'

/** GET /api/dashboard: figures about every ticket, for the dashboard. */
export interface DashboardResponse {
  /** Every ticket, including those the AI is still working on. */
  totalTickets: number
  /** Tickets with status open. */
  openTickets: number
  /**
   * Resolved or closed tickets the AI answered with no staff reply: the AI's
   * reply was the whole answer.
   */
  aiResolvedTickets: number
  /** `aiResolvedTickets` as a percentage of `totalTickets` (0–100); null without tickets. */
  aiResolvedPercent: number | null
  /**
   * Average time from a ticket's creation to it being resolved or closed, in
   * milliseconds, over every resolved or closed ticket; null if there is none.
   */
  averageResolutionMs: number | null
  /**
   * Tickets received each day over the last `DASHBOARD_DAYS` days, oldest
   * first, ending today; days without tickets are there with 0. Days are
   * counted in the request's `timeZone`.
   */
  ticketsPerDay: TicketsOnDay[]
}

/** How many tickets arrived on one day. */
export interface TicketsOnDay {
  /** The day, `YYYY-MM-DD`. */
  date: string
  count: number
}

/** How many days `DashboardResponse.ticketsPerDay` covers, today included. */
export const DASHBOARD_DAYS = 30

/**
 * Whether `timeZone` is an IANA time zone name (`Area/City`, `UTC`) this
 * runtime knows. Offsets such as `+05:00` are refused: Intl accepts them, but
 * PostgreSQL reads them with the opposite sign.
 */
function isTimeZone(timeZone: string) {
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(timeZone)) {
    return false
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone })
    return true
  } catch {
    return false
  }
}

/**
 * GET /api/dashboard's query: `timeZone` (IANA, e.g. `Europe/Lisbon`; default
 * UTC) says where a day starts and ends for `ticketsPerDay`.
 */
export const dashboardQuerySchema = z.object({
  timeZone: z
    .string()
    .max(64)
    .refine(isTimeZone, 'Unknown time zone.')
    .default('UTC'),
})

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>

/** Longest sender display name of an inbound email, in characters. */
export const EMAIL_FROM_NAME_MAX_LENGTH = 200

/** Longest subject of an inbound email, in characters. */
export const EMAIL_SUBJECT_MAX_LENGTH = 500

/**
 * Longest plain-text body of an inbound email, in characters. With the HTML
 * version's limit it still fits the webhook's 1 MB request limit.
 */
export const EMAIL_BODY_MAX_LENGTH = 100_000

/**
 * Longest HTML version of an inbound email, in characters. Half the webhook's
 * 1 MB request limit, so the plain-text body and the rest still fit; it also
 * bounds what the client sanitises and renders.
 */
export const EMAIL_HTML_MAX_LENGTH = 500_000

/**
 * An email received by the support mailbox, which becomes a ticket. Email
 * ingestion validates what it parsed from the message with this schema.
 */
export const inboundEmailSchema = z.object({
  from: emailSchema,
  /** The sender's display name, if the email had one. */
  fromName: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    z.preprocess(
      emptyToUndefined,
      z
        .string()
        .max(
          EMAIL_FROM_NAME_MAX_LENGTH,
          `Sender name must be at most ${EMAIL_FROM_NAME_MAX_LENGTH} characters.`,
        )
        .optional(),
    ),
  ),
  subject: z
    .string()
    .trim()
    .min(1, 'Subject is required.')
    .max(
      EMAIL_SUBJECT_MAX_LENGTH,
      `Subject must be at most ${EMAIL_SUBJECT_MAX_LENGTH} characters.`,
    ),
  /** Plain text. */
  body: z
    .string()
    .trim()
    .min(1, 'Body is required.')
    .max(
      EMAIL_BODY_MAX_LENGTH,
      `Body must be at most ${EMAIL_BODY_MAX_LENGTH} characters.`,
    ),
  /** The HTML version, if the email had one. Untrusted: render only through the client's SafeHtml. */
  bodyHtml: z
    .string()
    .max(
      EMAIL_HTML_MAX_LENGTH,
      `HTML body must be at most ${EMAIL_HTML_MAX_LENGTH} characters.`,
    )
    .optional(),
})

export type InboundEmail = z.infer<typeof inboundEmailSchema>

/** POST /api/inbound-email (webhook): the ticket the email became. */
export interface InboundEmailResponse {
  ticket: { id: number }
}
