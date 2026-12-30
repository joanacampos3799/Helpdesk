# Implementation Plan

Based on `project-scope.md` and `tech-stack.md`. Each phase ends with something that works and can be tested on its own. Tasks are meant to be small: roughly half a day to a day each.

**Approach:** AI replies are built as **drafts that an agent reviews and sends** first. Sending AI replies automatically is a separate, later phase, turned on only after the drafts are measured to be accurate enough.

---

## Phase 0: Project Setup

Goal: an empty app that runs locally with one command.

- [x] 0.1 Create the repository and folder structure (`client/`, `server/`, `shared/` for types used by both)
- [x] 0.2 Set up TypeScript, oxlint (instead of ESLint) and Prettier for client and server
- [x] 0.3 Create the React + Vite client
- [x] 0.4 Create the Express server w
- [x] 0.5 Add Docker Compose with PostgreSQL for local development
- [x] 0.6 Set up Playwright end-to-end tests with a separate database (`helpdesk_test`); no tests written yet

---

## Phase 1: Authentication and User Management

Goal: the admin can log in and create agents; nobody can sign themselves up.

- [x] 1.1 Install Better Auth with the Prisma adapter and generate the auth tables (user, session, account)
- [x] 1.2 Configure email and password login with public sign-up disabled
- [x] 1.3 Configure database sessions (cookie cache off) and an HTTP-only, secure session cookie
- [x] 1.4 Add `admin` and `agent` roles (a `role` column on the user; the Better Auth admin plugin was dropped)
- [x] 1.5 Write the seed script that creates the first admin from environment variables (and does nothing if an admin already exists)
- [x] 1.6 Add server middleware: `requireAuth` and `requireRole("admin")`
- [x] 1.7 Build the login page and logout
- [x] 1.8 Add protected routes in the client and redirect to login when the session ends
- [x] 1.9 Build the app layout: navigation, current user, logout
- [x] 1.10 Build the admin Users page: list users (`GET /api/users`, admin only; table at `/users`)
- [x] 1.11 Add "Create agent" API and form (name, email, temporary password): `POST /api/users` (admin only) and the "Create user" dialog on `/users`
- [x] 1.11b Delete users from the Users page: soft delete (`deletedAt`, email freed for reuse), confirmation dialog, admin cannot be deleted (`DELETE /api/users/:id`)
- [ ] 1.12 Add deactivate / reactivate agent, which also ends their sessions (needs its own column on the user, e.g. `active`)
- [ ] 1.13 Add change password for the logged-in user
- [ ] 1.14 Add a scheduled job to delete expired sessions (can wait until pg-boss is added in Phase 3)
- [ ] 1.15 Tests: sign-up is rejected, agents cannot reach admin routes, a deactivated user's session stops working
- [x] 1.16 Security review fixes: sign-in rate limiting that can't be bypassed with spoofed IP headers (on in production only), `TRUST_PROXY`, `helmet` security headers
- [ ] 1.17 Remaining security review suggestions: make `bun run start` set `NODE_ENV=production` (otherwise sign-in has no rate limit); in `safeRedirectPath()` also reject backslashes anywhere and control characters; require `BETTER_AUTH_URL` and `CLIENT_ORIGIN` in production; minimum password length in the seed script; `bun audit fix`; move `shadcn` to the client's devDependencies

**Done when:** the seeded admin logs in, creates an agent, the agent logs in, and the agent cannot open the Users page.

---

## Phase 2: Tickets (Manual)

Goal: tickets can be viewed and managed in the app. They are created by a seed script for now; email comes in Phase 3.

- [ ] 2.1 Prisma schema: `Ticket` (subject, body and optional HTML body, status, category, sender email and name, assigned agent, timestamps)
- [ ] 2.3 Enums for status (`OPEN`, `RESOLVED`, `CLOSED`) and category (`GENERAL_QUESTION`, `TECHNICAL_QUESTION`, `REFUND_REQUEST`)
- [ ] 2.4 Seed script with sample tickets
- [x] 2.5 API: list tickets with paging, filters (status, category, assigned agent) and sorting
- [ ] 2.6 API: get one ticket with its body
- [x] 2.7 API: change status, change category, assign agent (with Zod validation)
- [x] 2.8 Ticket list page with TanStack Table: columns, sorting, paging
- [x] 2.9 Filter controls on the ticket list, kept in the URL so filtered views can be shared
- [x] 2.10 Text search on subject and sender email
- [ ] 2.11 Ticket detail page: header, status, category, assignment, the email body
- [x] 2.12 Status, category and assignment controls on the detail page
- [ ] 2.13 Tests for the ticket API (filters, validation, permissions)

**Done when:** an agent can find a seeded ticket, read it, assign it to themselves and mark it resolved.

---

## Phase 3: Receiving Email

Goal: real emails become tickets.

> **Blocked on:** which mailbox the support email comes from (Microsoft 365, Gmail, other). Decide this before starting the phase.

- [ ] 3.1 Set up the email provider or mailbox access and a test address
- [ ] 3.2 Add pg-boss: start it with the server, create queues, run a separate worker process (pg-boss is added, with the `classify-ticket` queue; its worker still runs in the server process)
- [ ] 3.3 Prisma schema: `RawEmail` to store every incoming email as received
- [ ] 3.4 Inbound endpoint (webhook or poller) that verifies the request, saves the raw email, queues a job and returns quickly
- [ ] 3.5 Worker: parse the email (sender, subject, plain-text body, message IDs)
- [ ] 3.6 Worker: thread matching. A reply to an existing ticket is added as a message; anything else creates a new ticket
- [ ] 3.7 Reopen a Resolved ticket when the student replies (decide whether Closed tickets also reopen)
- [ ] 3.8 Ignore auto-replies, bounces and emails from the system's own address
- [ ] 3.9 Prevent duplicates if the same email is delivered twice
- [ ] 3.10 Configure retries with backoff and a dead-letter queue for jobs that keep failing
- [ ] 3.11 Tests with saved sample emails: new email, reply, auto-reply, duplicate

**Done when:** sending an email to the test address creates a ticket, and replying to it adds a message to the same ticket.

---

## Phase 4: Sending Replies

Goal: agents reply to students from the app.

- [ ] 4.1 Outbound email sending through the chosen provider
- [ ] 4.2 Set threading headers so the student's email app shows the reply in the same conversation
- [x] 4.3 Reply box on the ticket detail page (replies are saved and shown in a thread under the message; not emailed until 4.1 / 4.4)
- [ ] 4.4 Send the reply as a queued job; save it as an outgoing message only once sending succeeds
- [ ] 4.5 Show sending and failed states, with a retry button
- [ ] 4.6 Option to mark the ticket Resolved when sending
- [ ] 4.7 Tests: reply is sent, saved and threaded; a failed send is visible to the agent

**Done when:** an agent replies in the app, the student receives it in the same email thread, and the student's answer comes back into the ticket.

---

## Phase 5: AI Classification and Summaries

Goal: every new ticket is categorised and summarised automatically.

- [ ] 5.1 Add `@anthropic-ai/sdk` and the API key setting; one AI service module for all Claude calls
- [ ] 5.2 Prisma: AI fields on the ticket (AI category, summary, when it was processed, any error)
- [ ] 5.3 Write the classification and summary prompt, with the three categories and what each covers
- [ ] 5.4 Call Claude with structured output; validate the result with Zod
- [x] 5.5 Queue an AI job after each new ticket is created; retry on failure (classification only, with OpenAI `gpt-5.4-nano`; see `server/src/classification.ts`)
- [ ] 5.6 If classification fails, leave the category empty and show the ticket as "needs review"
- [ ] 5.7 Show the summary in the ticket list and on the detail page
- [ ] 5.8 Record when an agent changes the AI's category, so accuracy can be measured
- [ ] 5.9 Log each AI call's tokens and cost
- [ ] 5.10 Test set: 50 or more real past emails with the correct category; script that measures accuracy

**Done when:** new emails arrive already categorised and summarised, and the test set shows an accuracy figure you are happy with.

---

## Phase 6: Knowledge Base and AI Reply Drafts

Goal: agents get a suggested reply for every ticket, based on the knowledge base.

> **Blocked on:** where the knowledge base content comes from and who maintains it.

- [ ] 6.1 Prisma schema: `KnowledgeArticle` (title, content, active, updated at)
- [ ] 6.2 Admin pages to list, create, edit and deactivate articles
- [ ] 6.3 Import the existing knowledge base content
- [ ] 6.4 Write the reply-drafting prompt: tone, length, use only knowledge base facts, say when it doesn't know
- [ ] 6.5 Send the active articles in the prompt with prompt caching
- [ ] 6.6 Generate a draft as a queued job after classification
- [ ] 6.7 Show the draft in the reply box on the ticket detail page, for the agent to edit and send
- [ ] 6.8 "Regenerate draft" button
- [ ] 6.9 Refund requests: still drafted, but clearly marked as needing careful review
- [ ] 6.10 Record whether each draft was sent unchanged, edited or discarded
- [ ] 6.11 Check reply quality on the test set from 5.10

**Done when:** agents see a useful draft on most tickets, and the edit rate is being tracked.

---

## Phase 7: Dashboard

Goal: one page showing the state of the helpdesk.

- [ ] 7.1 API: counts by status and by category
- [ ] 7.2 API: tickets per agent, unassigned tickets
- [ ] 7.3 API: average time to first response and time to resolve
- [ ] 7.4 API: AI measures, including category correction rate and draft sent-unchanged rate
- [ ] 7.5 Dashboard page with stat tiles and simple charts
- [ ] 7.6 Date range filter
- [ ] 7.7 Click through from a number to the filtered ticket list

**Done when:** the admin can see workload, response times and how well the AI is doing.

---

## Phase 8: Automatic AI Replies (Optional, Later)

Goal: the AI replies to students by itself for simple, high-confidence tickets.

> Start only once Phase 6 shows a high rate of drafts sent unchanged.

- [ ] 8.1 Decide which categories can be sent automatically (refund requests should not be)
- [ ] 8.2 Add a confidence check to the drafting step
- [ ] 8.3 Admin setting to turn automatic replies on or off, per category
- [ ] 8.4 Send automatically when allowed and confident; otherwise keep it as a draft
- [ ] 8.5 Label automatically sent replies in the ticket thread
- [ ] 8.6 Daily review list of automatically sent replies for agents to spot-check

**Done when:** automatic replies are on for at least one category, and agents review them regularly.

---

## Phase 9: Production Readiness and Launch

Goal: safe to run with real student data.

- [ ] 9.1 Production Docker images for app and worker
- [ ] 9.2 Security: rate limiting on login, secure headers, CORS, check webhook signatures
- [ ] 9.3 Error tracking and structured logs
- [ ] 9.4 Database backups and a tested restore
- [ ] 9.5 Data retention: how long tickets and raw emails are kept, and a job to delete old ones
- [ ] 9.6 Privacy sign-off for sending student emails to the AI provider
- [ ] 9.7 End-to-end tests with Playwright for login, email-to-ticket and reply
- [ ] 9.8 Deploy to a staging environment and test with real emails
- [ ] 9.9 Write a short guide for agents and the admin
- [ ] 9.10 Launch: switch the support mailbox over; keep the old process available for the first week

**Done when:** real support email goes through the system and agents work from it.

---

## Open Decisions That Block Work

| Decision                                                    | Blocks                          |
| ----------------------------------------------------------- | ------------------------------- |
| Which mailbox / email provider                              | Phase 3, Phase 4                |
| Where the knowledge base comes from and who maintains it    | Phase 6                         |
| Whether Closed tickets reopen when a student replies        | Task 3.7                        |
| How tickets are assigned (manual only, or automatic)        | Task 2.7, later routing         |
| Privacy approval for using an AI provider with student data | Phase 5 with real data, Phase 9 |
| Hosting location and region                                 | Phase 9                         |
