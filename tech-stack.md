# Tech Stack

## Overview

| Layer | Choice |
|---|---|
| Language | TypeScript (frontend and backend) |
| Frontend | React + Vite, Tailwind CSS, shadcn/ui |
| Data tables | TanStack Table |
| Server state | TanStack Query |
| Backend | Node.js + Express |
| Database | PostgreSQL |
| ORM | Prisma |
| Validation | Zod |
| Authentication | Better Auth (database sessions), roles in our own `role` column |
| Background jobs | pg-boss (PostgreSQL-backed queue) |
| Email | Mailbox API (Microsoft Graph or Gmail API) or an inbound email service (Postmark, Mailgun, SendGrid) - to be decided |
| AI | Claude API via `@anthropic-ai/sdk` |
| Testing | Vitest (unit), Playwright (end-to-end) |
| Deployment | Docker Compose (app, worker, PostgreSQL) |

## Authentication

- **Library:** Better Auth with email and password login.
- **Sessions:** stored in the database (a `session` table in PostgreSQL). The browser holds only an HTTP-only session cookie; every request is checked against the database.
  - Sessions can be revoked at once: logging out, deactivating an agent or resetting a password ends their sessions immediately.
  - Do not enable Better Auth's cookie cache, or JWT sessions. Either would let a revoked session keep working until the cached cookie or token expires.
  - Session lifetime: Better Auth's defaults are 7 days, extended once a day while the user is active. Decide whether a shorter lifetime suits a staff tool.
  - Expired sessions should be removed from the table periodically (for example with a scheduled pg-boss job).
- **No public sign-up:** email and password sign-up is disabled.
- **First admin:** created at deployment by a seed script, using credentials from environment variables. The admin should change the password after first login.
- **Agents:** created by the admin through our own API, with the `agent` role.
- **Roles:** `admin` and `agent`. Every API route checks the role on the server, not only in the UI.

## Database

- PostgreSQL with Prisma for schema and migrations.
- Ticket status (`OPEN`, `RESOLVED`, `CLOSED`) and category (`GENERAL_QUESTION`, `TECHNICAL_QUESTION`, `REFUND_REQUEST`) are Prisma enums.
- The same database holds auth tables (users, sessions, accounts) and the pg-boss job tables, so there is only one data store to run and back up.

## Email Processing

1. The inbound email webhook (or mailbox poller) saves the raw email and queues a job, then returns immediately.
2. A worker matches the email to an existing ticket by its thread, or creates a new ticket.
3. The worker queues the AI jobs for the ticket.
4. Failed jobs are retried with backoff by pg-boss, so an outage in the email or AI service does not lose tickets.

## AI

- **Provider:** Claude API, official TypeScript SDK (`@anthropic-ai/sdk`).
- **Model:** `claude-opus-5-5`. A cheaper model (Sonnet 5.5 or Haiku 5.5) may be enough for classification; decide after testing on real past tickets.
- **Classification and summary:** one call returning structured output (category and summary), validated with Zod before it is saved.
- **Reply drafts:** a second call that writes a reply from the knowledge base.
- **Knowledge base:** start by including the whole knowledge base in the prompt with prompt caching. Add search (pgvector) only if it grows too large for that.
- **Rough cost:** about $10-25 per day at 300 emails a day before caching. Caching the knowledge base lowers this.

## Open Decisions

- Which mailbox the support email comes from (Microsoft 365, Gmail, other), which decides the email integration.
- Whether university single sign-on (SSO) is required.
- Hosting location and region, if student data must stay in a particular region.
- Session lifetime for staff accounts.
