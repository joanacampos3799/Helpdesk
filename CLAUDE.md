# Helpdesk

AI-powered ticket management system for student support: support emails become tickets, which the AI classifies, summarises and drafts replies for, and agents review.

Read before planning or building a feature:
- `project-scope.md`: problem, features, ticket statuses, categories, roles
- `tech-stack.md`: chosen libraries and the reasons for them
- `implementation-plan.md`: phases and tasks; work through it in order and tick tasks off when done

## Documentation: use Context7

Always use the Context7 MCP tools to fetch up-to-date documentation before writing code, configuration or commands that use a library, framework or tool, and before stating how one works. This project uses recent major versions whose APIs may differ from training data (TypeScript 7, Vite 8, React 19, Express 5, Bun, PostgreSQL 18, and later Prisma, Better Auth, pg-boss, the Anthropic SDK).

1. `resolve-library-id` with the library name, unless the ID is already known.
2. `query-docs` with that ID and one focused question; one call per topic.
3. Write the code from the fetched docs. If Context7 has no answer, say what was not checked.

Known library IDs:

| Library | Context7 ID |
|---|---|
| Bun | `/websites/bun` |
| Vite | `/websites/vite_dev` |
| Express | `/websites/expressjs` |
| PostgreSQL Docker image | `/docker-library/postgres` |
| Prisma | `/llmstxt/prisma_io_llms-full_txt` |
| Better Auth | `/better-auth/better-auth` |
| pg-boss | `/timgit/pg-boss` |

## Structure

Bun workspace (root `package.json` lists the workspaces):

```
client/   React 19 + Vite 8 + TypeScript
server/   Express 5 + TypeScript, run directly by Bun (no build step)
shared/   Types shared by client and server, imported as @helpdesk/shared
e2e/      Playwright end-to-end tests (own workspace, @helpdesk/e2e)
```

- Server: `createApp()` in `server/src/app.ts` builds the Express app; `server/src/index.ts` only starts it. Tests use `createApp()` directly.
- All API routes live under `/api`. Unknown `/api` routes return a JSON 404; errors go to one error handler that returns JSON.
- Types for API request and response bodies go in `shared/src/index.ts` so client and server agree.
- Database: Prisma 7 (stable 7.x; npm's `latest` tag points at an 8.0 release candidate, don't upgrade to it by accident). Schema in `server/prisma/schema.prisma`, config in `server/prisma.config.ts`, client created in `server/src/db.ts` with the `@prisma/adapter-pg` driver adapter. The generated client is in `server/src/generated/` (gitignored, never edit). Run the Prisma CLI through Bun (`bun --bun prisma`) so `server/.env` is loaded.
- `createApp()` takes its dependencies (such as `checkDatabase` and `auth`) as arguments, so tests can pass stubs instead of a real database.
- Auth: Better Auth; see [Authentication](#authentication) below.
- Client: React Router 8 in data mode. Routes are objects in `client/src/routes.tsx` (`routes`, also used by `routes.test.tsx`); `client/src/router.tsx` passes them to `createBrowserRouter`, rendered by `RouterProvider` from `react-router/dom` in `main.tsx`; everything else is imported from `react-router` (there is no `react-router-dom`). Load data in route `loader`s (through TanStack Query; see Server data below) and handle submissions in `action`s with `<Form>` / `useFetcher`, rather than `useEffect` + `useState`. Loaders run in the browser and call `/api`.
- Server data: TanStack Query (v5) with axios, following the Users page (`client/src/pages/users/queries/users.ts` and `client/src/pages/users/users.ts`). Define the request once with `queryOptions` in the `queries/` folder of the page that owns it (`client/src/pages/<page>/queries/`); its `queryFn` calls `api` (axios instance in `client/src/helpers/api.ts`, `baseURL: '/api'`, never `fetch`) and passes on the `signal`. The route `loader` fills the cache with `await queryClient.query({ ...xQuery, staleTime: 'static' })` (`queryClient` from `client/src/helpers/query-client.ts`) and passes errors to `throwRouteError(error, request)` (401 → login, 403 → home, else the error page). The component reads the same options with `useSuspenseQuery`. The cache is cleared on sign in and sign out (`loginAction`, `logoutAction`); keep it that way. Devtools are rendered in `main.tsx` (development only). Better Auth calls still go through `authClient`.
- Loaders and actions live in `.ts` files (such as `client/src/pages/login/login.ts`), not component files, so component files export only components (fast refresh).
- Forms: React Hook Form with a Zod schema (`zodResolver` from `@hookform/resolvers/zod`, `import * as z from 'zod'`, Zod 4) and shadcn's `Field` components with `Controller`, following `pages/login/components/LoginForm.tsx`. On a valid submit, pass the values to the route action with `useSubmit()`; the action parses the same schema again with `safeParse`. Keep the schema next to the action, in the page's `.ts` file.
- Errors from an action (`{ ok: false, error }`, or a login failure): show them with `<ErrorAlert title="Could not …" error={error} />` from `client/src/ui/ErrorAlert.tsx`, never a hand-built destructive `Alert`. It renders nothing when `error` is empty, so place it without an `{error && …}` guard. It has `role="alert"`, so tests find it with `getByRole('alert')`.
- Untrusted HTML (an email's `bodyHtml`, later AI drafts): render it only with `<SafeHtml html={...} />` from `client/src/ui/SafeHtml.tsx`, the one place `dangerouslySetInnerHTML` is used. It cleans the HTML with `sanitizeHtml()` (`client/src/helpers/sanitize-html.ts`): DOMPurify, a private instance with a strict allow-list: text structure, lists, tables and links only; no images (tracking pixels), no `style`, `class` or `id`; links only `http(s):` / `mailto:`, opened with `target="_blank" rel="noopener noreferrer nofollow"`. Plain text stays the default: the ticket's Message card (`TicketMessage`) and each reply in `TicketReplies` show `body`, with "Plain text" / "Formatted" buttons when there is a `bodyHtml` (`EmailViewToggle` and `EmailBody` in `pages/ticket/components/EmailBody.tsx`). Tests that render `SafeHtml` must start with `// @vitest-environment jsdom`: DOMPurify doesn't work correctly under happy-dom (it keeps `<script>`).
- UI: Tailwind CSS 4 (Vite plugin) and shadcn/ui (Radix base, `nova` style, `client/components.json`), with the Helpdesk "sky" theme in `client/src/index.css` and the Onest font (`@fontsource-variable/onest`). Use the theme's colour classes (`text-muted-foreground`, `text-destructive`, `bg-primary`) rather than raw Tailwind colours. Colours:
  - `primary` is a **light** sky fill (`#aedaf7`) with dark text (`primary-foreground`): buttons, the active nav item, avatars. It is too faint for text on white, so text and icons in the brand colour use `text-brand` (`#2876ba`, also the focus `ring`); links styled by the button/badge `link` variant, `SafeHtml` and `field.tsx` use it.
  - `ai` (lilac `#dcd3ff`, with `ai-foreground`) marks everything the AI does: the `ai` button variant (Summarize, Polish), AI replies (`bg-ai-soft`, bot icon), the summary card, AI figures on the dashboard and the AI agent's row on the Users page. Use the bot icon (`BotIcon`) for the AI agent, sparkles for AI tools an agent uses.
  - `chart-bar` (`#6db6ea`) for chart bars.
  - The header nav is a pill group of `NavItem`s, each with a lucide icon. Dashboard figures (`StatTile`) take an `icon` and a `tone` (`brand`, `ai`, `neutral`) and sit in one row on wide screens.
  - Dark-mode variables exist but nothing turns dark mode on. Generated components are in `client/src/ui/` and import `cn` from `@/helpers/utils` (which re-exports the `cn` package). Add more with `bunx --bun shadcn@latest add <name> -y` from `client/`. Local change to keep: `ui/input.tsx` has an `autofillReset` class list that hides Chrome's autofill background and text colour; never re-add `input` with `--overwrite` without putting it back. Likewise `ui/button.tsx` (the `ai` variant, and `link` uses `text-brand`), `ui/badge.tsx` (`link` uses `text-brand`), and `ui/dialog.tsx` and `ui/alert-dialog.tsx`: the overlay is `bg-black/50` with no backdrop blur (shadcn's default is `bg-black/10` plus `backdrop-blur-xs`). If `init` must be re-run, use `bunx --bun shadcn@latest init -b radix -p nova -y --no-monorepo --no-rtl` (the CLI now defaults to Base UI, and plain `init` prompts). Import alias `@/` → `client/src/`.

## Authentication

Better Auth, email and password only. No public sign-up, no social login, no Better Auth admin plugin.

### Server

- `createAuth()` in `server/src/auth.ts` builds the instance; the database adapter is passed in. The app's Prisma-backed instance is `auth` in `server/src/db.ts`; tests use `memoryAdapter` (see `server/src/app.test.ts`).
- The handler is mounted at `/api/auth/*splat` with `toNodeHandler(auth)`, **before** `express.json()` (Better Auth reads the raw body). Don't add routes under `/api/auth` yourself.
- Sessions are stored in the database and checked on every request. Keep the cookie cache off and don't switch to JWT sessions: either would let a revoked session (sign out, deactivated agent, password reset) keep working until it expires.
- `emailAndPassword.disableSignUp: true`: the sign-up endpoint refuses everyone. Users are created by server code through `auth.$context`: `ctx.internalAdapter.createUser(...)` then `ctx.internalAdapter.linkAccount({ providerId: 'credential', password: await ctx.password.hash(...) })`. `server/src/seed.ts` and `createUserAndSignIn()` in `app.test.ts` do this; reuse the pattern when the admin's "create agent" endpoint is built.
- Rate limiting is on only in production: the `rateLimit` option of `createAuth()` defaults to `NODE_ENV === 'production'`. Bun doesn't set `NODE_ENV`, so production must set `NODE_ENV=production`, or sign-in has no brute-force protection. It's off in development and in the e2e stack. Sign-in allows 3 attempts per 10 seconds per client IP. Better Auth reads the IP only from `CLIENT_IP_HEADER` (`x-helpdesk-client-ip`), which `createApp()` overwrites with Express's `req.ip` on every `/api/auth` request, so clients can't spoof it with `X-Forwarded-For`. Behind a reverse proxy set `TRUST_PROXY` (hops or proxy addresses, passed to Express's `trust proxy`); without it every client behind the proxy shares one limit. Better Auth's in-memory counts are shared by all instances in a process, so rate-limit tests each use their own client IP; other tests use `createTestAuth({ rateLimit: false })`.
- `helmet()` sets security headers on every response and removes `X-Powered-By`.
- `trustedOrigins` is `CLIENT_ORIGIN`. A request from any other origin fails with "Invalid origin".
- Auth tables (`user`, `session`, `account`, `verification`) are hand-written in `schema.prisma` to match Better Auth's core schema. If a plugin or additional field adds columns, add them there and run `bun run db:migrate`.
- Env (in `server/.env`): `BETTER_AUTH_SECRET` (at least 32 characters, e.g. `openssl rand -base64 32`), `BETTER_AUTH_URL` (the API's URL), `CLIENT_ORIGIN` (the browser origin), `TRUST_PROXY` (only behind a reverse proxy). `WEBHOOK_SECRET` (at least 32 characters) for the inbound email webhook. In production also set `NODE_ENV=production`. `SEED_EMAIL` / `SEED_PASSWORD` / `SEED_NAME` for `bun run db:seed`.

### Roles

- `admin` and `agent`, stored in `user.role` (Prisma `enum Role`, default `agent`). Declared in `createAuth()` as a user additional field with `input: false`, so it is on `session.user` / `res.locals.user` and no auth endpoint accepts it from the client (a test covers this).
- The values must match in four places: the Prisma enum, the `Role` enum in `@helpdesk/shared`, the field type in `server/src/auth.ts`, and `inferAdditionalFields` in `client/src/helpers/auth-client.ts`. `server/src/enum-check.ts` (`SenderType` now includes `ai`) fails the typecheck if a shared enum (`Role`, `TicketStatus`, `TicketCategory`, `SenderType`) and its Prisma enum differ. In code use `Role.Admin` / `Role.Agent`, never string literals.
- Change a user's role only from server code (Prisma or the internal adapter). There is exactly **one admin**. The seed creates them, or promotes the `SEED_EMAIL` user if they already exist; if a different user is already the admin it refuses, changes nothing and exits 1 (e.g. after the admin changed their email in the app: set `SEED_EMAIL` to their new email). Nothing in the app or API can make someone an admin.

### Protecting API routes

- `requireAuth` (from `createRequireAuth(auth)` in `server/src/require-auth.ts`): 401 with an `ApiError` body without a valid session; otherwise `res.locals.user` and `res.locals.session` are set (typed via `Express.Locals`). Every route except `/api/health`, `/api/auth/*` and webhooks needs it.
- Admin-only routes must check the role on the server too, not just hide the page: put `requireRole(Role.Admin)` (in `server/src/require-auth.ts`) after `requireAuth`; it answers 403 with an `ApiError`. Test each admin route for 401, 403 and success, as `GET /api/users` does.
- User endpoints live in their own Express router: `createUsersRouter(auth, requireAuth)` in `server/src/users-router.ts`, mounted at `/api/users` by `createApp()`. The router applies `requireAuth` and `requireRole(Role.Admin)` to all its routes; the logic behind them (`listUsers`, `createAgent`) is in `server/src/users.ts`. Add new `/api/users/...` endpoints there. Group other features the same way (one `<feature>-router.ts` per resource, mounted in `createApp()`).
- `GET /api/users` (admin only) returns `UsersResponse`: every user sorted by name, via `listUsers()` in `server/src/users.ts` (Better Auth's `internalAdapter.listUsers`, so it works with the in-memory test adapter; capped at `USER_LIST_LIMIT`, no pagination yet).
- `POST /api/users` (admin only) creates an **agent** from `CreateUserRequest` (name, email, password) via `createAgent()` in `server/src/users.ts` (checks `findUserByEmail`, then `createCredentialUser`). Answers 201 `CreateUserResponse`, 400 `ApiError` with the first validation message, 409 if the email is taken (compared in lower case). The role is never read from the body.
- `PATCH /api/users/:id` (admin only) changes name and email, and the password if one is given (`UpdateUserRequest`; empty or missing keeps it), via `updateUser()` in `server/src/users.ts`. A new password ends **all** of that user's sessions except the admin's own current one (`keepSessionToken`), so editing yourself doesn't sign you out. Answers 200 `UpdateUserResponse`, 400, 404 `User not found.`, or 409 if another user has the email. The role is never read from the body; there is no way to change roles through the API.
- `DELETE /api/users/:id` (admin only) **soft-deletes** a user via `deleteUser()` in `server/src/users.ts`. Answers 204, 404 `User not found.` (also for an already deleted user), or 400 `The admin cannot be deleted.` (400, not 403, so the dialog shows it). Never delete user rows; always use `deleteUser()`. It:
  - sets `user.deletedAt` and moves the address to `user.deletedEmail`, replacing `email` with `deleted+<id>@deleted.invalid` (lowercased like every email), so the address can be reused for a new user;
  - ends all the user's sessions (`deleteUserSessions`);
  - unassigns every ticket assigned to them that isn't closed (closed tickets keep their assignee). `deleteUser(auth, db, id)` takes the Prisma client for this; `createUsersRouter(auth, db, requireAuth)` passes it.
  - Both columns are Better Auth additional fields with `input: false, returned: false`. A `databaseHooks.session.create.before` hook in `server/src/auth.ts` refuses any new session for a deleted user with the same 401 as a wrong password.
  - `listUsers()` leaves deleted users out (filtered in JS: the in-memory adapter can't match null, so deleted rows still count toward `USER_LIST_LIMIT`; filter in the query when pagination is added), and `updateUser()` treats them as not found. Deleting an already deleted user ends their sessions and unassigns their tickets again (so a retry repairs a half-done delete) and answers 404. The session hook also checks without a request context (fails closed). Code added later that reads users (e.g. assigning tickets) must skip deleted users too.
- Validation shared by client and server: `createUserSchema` / `updateUserSchema` (Zod, built from the same field rules) lives in `@helpdesk/shared` (which depends on `zod`), so the form and the API check the same rules (name ≥ 3 after trim, email, password 8–`PASSWORD_MAX_LENGTH`). Put a schema there whenever the server validates the same body as a client form.
- Treat any role other than `admin` as `agent` (least privilege), as `/api/me` does.
- `GET /api/me` returns the current user as `MeResponse` (from `@helpdesk/shared`).
- Webhooks (called by other services, not users) use `requireWebhookSecret` instead of `requireAuth`: `createRequireWebhookSecret(secret)` in `server/src/require-webhook-secret.ts` compares the `X-Webhook-Secret` header with `WEBHOOK_SECRET` in constant time; 401 if it is missing or wrong, 503 if no secret is configured, and it throws at startup if the secret is under 32 characters. Mount webhook routers before `express.json()`, put the secret check before the body parser, and give them their own size limit.
- Replies: `TicketReply` rows (`ticket_reply`: ticket, `senderType`, plain-text body, optional `bodyHtml`, `createdAt`; `bodyHtml` is only for a student's email reply that had an HTML version, so agent replies always have null). `senderType` (`SenderType` enum: `agent` = staff in the app, `student` = the ticket's sender, by email later) says whose reply it is. Replies don't record which staff member wrote them; the page labels staff replies "Agent" and names student replies after `ticket.senderName`. `GET` / `PATCH /api/tickets/:id` return them as `TicketDetail.replies`, oldest first. `POST /api/tickets/:id/replies` (`server/src/replies-router.ts`; any signed-in user, any ticket) saves `createReplySchema` (body trimmed, 1–`REPLY_MAX_LENGTH`) as `SenderType.Agent` via `createReply()` in `server/src/tickets.ts` (the sender type is never read from the body), and bumps the ticket's `updatedAt`. Answers 201 `CreateReplyResponse`, 400, or 404. Replies are **not emailed** yet (Phase 4 needs the email provider). On the client, `ticketAction` sends POST submissions (the `ReplyForm` under the thread in `TicketReplies`) there and PATCH ones (the property selects) to the ticket update.
- Polish: `POST /api/tickets/:id/replies/polish` (same router, any signed-in user) takes a draft (`createReplySchema`) and answers `PolishReplyResponse` with an AI-improved version, signed "Best regards," and the signed-in user's name (`signReply()` adds it in code; the model is told to leave out any sign-off, so re-polishing never doubles it); it saves nothing. The AI lives in `server/src/ai.ts`: Vercel AI SDK (`ai` + `@ai-sdk/openai`), model `gpt-5.4-nano` (`POLISH_MODEL_ID`; `gpt-5-nano` was shut down), `OPENAI_API_KEY` in `server/.env`. `createApp()` takes it as the `polishReply` dependency (tests pass a stub; `ai.test.ts` uses `MockLanguageModelV4` from `ai/test`). Answers 400, 404, 502 (AI failed, or its answer was empty or too long) or 503 (no key). On the client the "Polish" button in `ReplyForm` posts `intent=polish` to `ticketAction` (`polishAction`) with its own fetcher and puts the result in the box for the agent to review and send. (This is OpenAI, not the Claude SDK planned in `tech-stack.md` for Phase 5.)
- Summary: `POST /api/tickets/:id/summary` (`server/src/tickets-router.ts`, any signed-in user, any ticket) answers `TicketSummaryResponse`: an AI summary of the ticket's first email and its replies, made anew on every request and never saved or cached (POST on purpose). `createTicketSummarizer()` in `server/src/ai.ts` (same model and key as Polish) sends each message cut to 4,000 characters and keeps the newest replies up to 30,000 characters in all, noting how many older ones were left out. `createApp()` takes it as the `summarizeTicket` dependency. Answers 404, 502 (AI failed, or its answer was empty or over `SUMMARY_MAX_LENGTH`) or 503 (no key). On the client, `TicketSummary` (under the Message card, keyed by ticket id) has the "Summarize" button (sparkles icon), which posts `intent=summarize` to `ticketAction` (`summarizeAction`) and shows the result in a "Summary" card.
- AI agent: a user named "AI" with the fixed id `AI_AGENT_ID` (`'ai-agent'`, in `@helpdesk/shared`), email `ai@helpdesk.invalid`, role agent and **no credential account** (nobody can sign in as it). Created by `bun run db:seed:ai` (`ensureAiAgent()` in `server/src/ai-agent.ts`; idempotent; leaves a soft-deleted one deleted, exit 1). A ticket the webhook hands to auto-resolve is created assigned to it (`findAiAgentId()`: null if not seeded or deleted, then the ticket stays unassigned). If the AI resolves it, it stays assigned to the AI agent; when the ticket is opened for agents instead (escalated, queueing failed, dead letter, `openStaleTickets()`), the shared `openForAgents` update in `auto-resolve.ts` also clears the assignee (a ticket in an AI status can only be the AI's). People can't assign tickets to it (`updateTicket()` answers `invalid-assignee`, and the admin's select leaves it out), but an agent may take a ticket it holds like an unassigned one (`canAssign()`, and "Assign to me" in `TicketAssignee`), and reopening a ticket it holds unassigns it. `PATCH` / `DELETE /api/users/:id` refuse it with 400 (`The AI agent cannot be edited.` / `... deleted.`), and the Users page shows its row without edit or delete buttons.
- Dashboard: `GET /api/dashboard` (`server/src/dashboard-router.ts`, any signed-in user) answers `DashboardResponse` from `getDashboardStats()` in `server/src/dashboard.ts`: total tickets (every status, AI ones included), open tickets, tickets resolved by the AI (resolved or closed, with an AI reply and no agent reply) and their percentage of the total, and the average resolution time (`ticket.resolvedAt - createdAt`, raw SQL). `resolvedAt` is set when a ticket is first resolved or closed (`updateTicket()`, or the AI's reply in `autoResolveTicket()`), kept when a resolved ticket is closed, and cleared when it is reopened; keep that up to date in any new code that changes a ticket's status. The migration filled it from `updatedAt` for tickets already resolved or closed. It also returns `ticketsPerDay`: tickets created on each of the last `DASHBOARD_DAYS` (30) days, oldest first, zero days included, with days counted in the `timeZone` query param (`dashboardQuerySchema`: IANA names only, default UTC; bare offsets are refused because PostgreSQL reads them with the opposite sign). Client: `/dashboard` (`pages/dashboard/`, "Dashboard" nav link for everyone); `dashboardQuery` sends the browser's time zone and is under `TICKETS_KEY`, so ticket changes refetch it. The bar chart (`TicketsPerDayChart`) is hand-built HTML (no chart library): one tab stop with arrow keys between days, and a tooltip on hover and focus; each bar's accessible name gives its day and count (there is no table view, by the user's choice). Its bars use the theme's `bg-chart-bar` (mid sky blue).
- `POST /api/inbound-email` (webhook, `server/src/inbound-email-router.ts`): an `InboundEmail` (`inboundEmailSchema` in `@helpdesk/shared`) becomes a new ticket via `createTicketFromEmail()` in `server/src/tickets.ts` (open, unassigned, General Question; the address is the name if there is no `fromName`; the sender email is lowercased; every field has a maximum length, checked after trimming: `fromName` 200, `subject` 500, `body` 100,000, `bodyHtml` 500,000 characters (`EMAIL_*_MAX_LENGTH`), and `from` 254). Answers 201 `InboundEmailResponse`, 400 with the first validation message or `Invalid JSON.`, 413 over 1 MB, 401, or 503.
- Classification (background): with `OPENAI_API_KEY` set, a ticket from the webhook starts **uncategorized** and the router calls `queueClassification(id)` (a `createApp()` dependency; tests pass a stub) before answering, so the response doesn't wait for the AI. If queueing fails it still answers 201 (a retry by the provider would duplicate the ticket); the ticket stays uncategorized. Without a key nothing is queued and the ticket gets General Question. The queue is pg-boss: `startBackgroundJobs()` in `server/src/jobs.ts` (one pg-boss instance for every AI queue) is called by `index.ts`, keeps its tables in the `pgboss` schema of the same database (outside Prisma's), and runs the worker **in the server process** (no separate worker process yet). Queue `classify-ticket`: 3 retries with exponential backoff from 30 s, then `classify-ticket-failed` (dead letter); the ticket then stays uncategorized for an agent. The job runs `classifyTicket()`, which calls `createTicketClassifier()` in `ai.ts` (same model and key as Polish; `Output.choice` over the `TicketCategory` values) and saves the category only while the ticket is still uncategorized, so an agent's choice is never overwritten (an agent who clears the category before the job runs gets it filled in, though).
- Auto-resolve (background): with `OPENAI_API_KEY` set and a knowledge base (`server/knowledge-base.md`, or `KNOWLEDGE_BASE_PATH`; read once at startup, so restart after editing it), a ticket from the webhook is created with status **`new`** (otherwise `open`) and the router also calls `queueAutoResolve(id)` (a `createApp()` dependency). Queue `auto-resolve-ticket` (`server/src/auto-resolve.ts`, same retries as classification, dead letter `auto-resolve-ticket-failed`) runs `autoResolveTicket()`: it moves the ticket to **`processing`**, then `createTicketResolver()` in `ai.ts` (same model; `Output.object` `{ resolved, reply }`, the whole knowledge base in the instructions) answers only when the knowledge base fully covers the email, no staff action is needed and no escalation rule applies (never refunds). If it answers, the reply is saved as `SenderType.Ai` (signed "Best regards," / `AI_SIGNATURE`) and the ticket becomes **`resolved`** (only while it is still `processing` with no replies); otherwise it becomes **`open`** for an agent. Each step only applies while the ticket is still in an AI status (`AI_TICKET_STATUSES`), so an agent's change wins; an AI failure leaves it `processing` and the retry picks it up. `openTicket()` opens it when queueing fails and in the dead-letter worker. `new` and `processing` are the AI's: `AGENT_TICKET_STATUSES` in `@helpdesk/shared` (open, resolved, closed) are the only ones the API accepts in `PATCH` and the list's `status` filter, and the only ones the client's selects offer. **Agents can't see or touch a ticket while the AI has it**: every query in `server/src/tickets.ts` includes `agentTicket` (status open, resolved or closed), so `GET /api/tickets` leaves `new` and `processing` tickets out and every other ticket route (`GET` / `PATCH /api/tickets/:id`, replies, polish, summary) answers 404 `TICKET_NOT_FOUND` for them; `TicketListItem.status` is typed `AgentTicketStatus`. Keep `agentTicket` in any new ticket query made for users. Safety net for lost jobs: `openStaleTickets()` opens tickets in an AI status for over `AI_STATUS_MAX_AGE_MS` (15 min); `index.ts` runs it at startup and every minute. The client labels AI replies "AI" in `TicketReplies`. Like agent replies, AI replies are **not emailed** yet (Phase 4).

### Client

- The Better Auth client is `authClient` in `client/src/helpers/auth-client.ts`. It calls `/api/auth` on the page's own origin (Vite proxies it in development). Use it only from loaders and actions, not from components.
- Session and sign in: `sessionLoader`, `logoutAction`, `APP_ROUTE_ID` and `safeRedirectPath()` are in `client/src/helpers/session.ts`; `loginLoader` / `loginAction` in `client/src/pages/login/login.ts`; `useCurrentUser()` in `client/src/hooks/useCurrentUser.ts`:
  - `sessionLoader` on the protected parent route (id `app`, `APP_ROUTE_ID`, component `ProtectedRoute`): redirects to `/login?redirectTo=<path>` without a session. Every signed-in page goes under it, inside `AppLayout`.
  - `loginLoader` sends a signed-in user away from `/login`; `loginAction` signs in and redirects to `redirectTo`.
  - `logoutAction`: sign out is a `<Form method="post" action="/logout">`, not a link.
  - Redirect targets go through `safeRedirectPath()`, which only allows same-site paths. Keep using it for anything taken from the URL.
- Components under the layout get the user from `useCurrentUser()`; don't fetch the session again.
- Role-restricted pages: nest them under `{ element: <ProtectedRoute roles={[Role.Admin]} />, children: [...] }` in `routes.tsx`. Users without the role are redirected to `/`. This only hides the page; the API must refuse the request as well.
- Pages so far: `/login`, `/` (home) and `/users` (admin only: table of users from `usersQuery` (`client/src/pages/users/queries/users.ts`) / `usersLoader` (`client/src/pages/users/users.ts`), plus a "Create user" button that opens `CreateUserDialog` and per row a pencil button that opens `EditUserDialog` and, except on the admin's row, a trash button that opens `DeleteUserDialog`, a confirmation `AlertDialog`). `/users/:userId` is an action-only route (a GET redirects to `/users`): its `userAction` sends `PATCH` submissions (the edit form) to `updateUserAction` and `DELETE` ones (the delete dialog) to `deleteUserAction`.
- Forms in a dialog: follow `client/src/pages/users/components/`: `CreateUserDialog.tsx` / `EditUserDialog.tsx` (the dialogs) and `UserForm.tsx` (one form for both: without a `user` prop it creates, with one it edits and an empty password is not sent). The form submits with `useFetcher` to the route's action (`createUserAction` on `/users`, `updateUserAction` on `/users/:userId`), which returns `UserActionData` (`{ ok: true }` or `{ ok: false, error }`) and, on success, `invalidateQueries` the list so the page refetches it. The form is a child of `DialogContent`, so it unmounts on close and every opening starts fresh; it calls `onSaved` (closing the dialog) when the fetcher is idle with `ok`. Field ids come from `useId()`, since many dialogs can be on one page. Component tests pass a stub action with `renderWithQuery(..., { action })` (the page's route) or `{ routes: [{ path, action }] }` (other routes) and drive the UI with `@testing-library/user-event`. Admin-only nav links in `AppLayout` are shown with `user.role === Role.Admin` and use `NavLink` for the active style; the nav spans the full width (logo and links left, user name and sign out right).

## Commands (run from the root)

| Command | Purpose |
|---|---|
| `bun install` | Install all workspace dependencies |
| `bun run dev` | Start client and server with reload |
| `bun run test` | Run unit tests: server (`bun test`) and client component tests (Vitest); not the e2e tests |
| `bun run typecheck` | Type-check every workspace |
| `bun run lint` | Lint with oxlint |
| `bun run format` / `format:check` | Format / check with Prettier |
| `bun run build` | Build the client |
| `bun run db:up` / `db:down` / `db:logs` | Local PostgreSQL via Docker Compose |
| `bun run db:migrate` | Create and apply a migration after changing `schema.prisma` |
| `bun run db:generate` | Regenerate the Prisma client (also runs on `bun install`) |
| `bun run db:deploy` / `db:studio` | Apply migrations without creating new ones / open Prisma Studio |
| `bun run db:seed:ai` | Create the AI agent (user "AI") that auto-resolved tickets are assigned to (skips if it exists) |
| `bun run db:seed` | Create the one admin from `SEED_EMAIL` / `SEED_PASSWORD` / `SEED_NAME` (skips if they exist; refuses, exit 1, if someone else is the admin) |
| `bun run test:component` | Run only the client component tests (see [Component tests](#component-tests)) |
| `bun run test:e2e` / `test:e2e:ui` / `test:e2e:report` | Run the Playwright tests / in UI mode / open the last HTML report |

Before calling work done, run `typecheck`, `test`, `lint` and `format:check`, and make sure they pass.

## Which tests to write

**Rule: an e2e test exists only if no unit, component or server test can check the behaviour.** Anything a unit test can check goes in a unit test, even if it is about sign-in, redirects or roles. If an e2e test repeats what a unit test checks, delete it.

- **Client (pages, components, forms, what is shown for some data, role-dependent UI, URL state, what a form sends to its action):** component tests. Seed the cache and stub the action instead of running the API.
- **Client loaders, actions and redirects:** unit tests with `authClient` mocked (`vi.mock('@/helpers/auth-client', ...)`, as in `helpers/session.test.ts` and `pages/login/login.test.ts`). Route-table behaviour (catch-all, action-only routes) is tested against the real `routes` from `client/src/routes.tsx` in a memory router (`routes.test.tsx`), and role guards with `ProtectedRoute.test.tsx`.
- **Server (API responses, validation, permissions 401/403, database queries, webhooks, cookie flags, Better Auth behaviour):** server tests with `bun test` (`server/src/*.test.ts`), which call the real Express app.
- **E2E (Playwright):** only what needs the whole stack and can't be seen from a unit test. What's in `e2e/tests/` now is the full list: signing in through the browser (`auth.setup.ts`), the session cookie surviving a reload and sign out ending it, one signed-out → login → back round trip, Better Auth's origin check (Better Auth turns it off under `bun test`), and one short "the pieces connect" test per major flow (creating an agent who then signs in; an email sent to the webhook appearing in the app). Add another one only for a new major flow, or for something with the same kind of reason.
- Before adding an e2e test, say why a unit, component or server test can't cover it. When an implementation-plan task asks for end-to-end tests, write component and server tests for it, and add e2e only under the rule above.

## Component tests

Client components and pages are tested with Vitest, React Testing Library and jest-dom, in a happy-dom DOM. No browser, API or database is needed.

### Running

| Command | Purpose |
|---|---|
| `bun run test:component` (root or `client/`) | Run every component test once |
| `bun run test:watch` (in `client/`) | Re-run affected tests on each change |
| `bunx vitest run src/pages/users/UsersPage.test.tsx` (in `client/`) | Run one file; add `-t "<test name>"` for one test |

`bun run test` runs them too, with the server tests. Vitest runs on Node (an exception to "Bun for everything"); start it through these commands, not with `bun test`, which would pick up the files with Bun's own runner and fail.

### Setup (already done)

- Config: the `test` block in `client/vite.config.ts` (happy-dom, `src/**/*.test.{ts,tsx}`, setup file), so tests share the app's `@/` alias and React plugin.
- `client/src/test/setup.ts` runs before each file: registers the jest-dom matchers (`@testing-library/jest-dom/vitest`) and calls `cleanup` after each test (Vitest globals are off, so Testing Library can't do it by itself).
- `client/src/test/render.tsx`: test helpers (`renderWithQuery`, `testAdmin`). Put new shared helpers here.
- Test files are type-checked by `client/tsconfig.test.json` (part of `bun run typecheck`) and excluded from the app's `tsconfig.app.json` and the build.

### Writing a test

- Put the file next to the component, named after it: `UsersPage.tsx` → `UsersPage.test.tsx`.
- Import `describe`, `test`, `expect` (and `vi` for mocks) from `vitest`; don't rely on globals.
- Pages: render with `renderWithQuery(Page, { path, user, seed })` from `@/test/render`. It puts the page in a memory router under the `app` route with a signed-in user (`user`, default `testAdmin`, so `useCurrentUser()` works) and a fresh `QueryClient`. `seed` fills the cache in place of the route's loader, using the same query options the page reads, so it is type-checked and nothing is fetched. The page renders synchronously; no `await` is needed for seeded data.

  ```tsx
  import { expect, test } from 'vitest'
  import { screen } from '@testing-library/react'
  import { usersQuery } from '@/pages/users/queries/users'
  import { renderWithQuery } from '@/test/render'
  import { UsersPage } from './UsersPage'

  test('shows the user count', () => {
    renderWithQuery(UsersPage, {
      path: '/users',
      seed: (client) =>
        client.setQueryData(usersQuery.queryKey, { users: [/* ... */] }),
    })
    expect(screen.getByText('1 user')).toBeInTheDocument()
  })
  ```

- Components that need neither the router nor queries: plain `render(<Component />)` from `@testing-library/react`.
- Query the way a user sees the page: `getByRole` (with `name`), `getByText`, `getByLabelText`; scope with `within(row)`. Avoid test ids and CSS class selectors. Use `findBy...` only for content that appears later.
- Assert with jest-dom matchers (`toBeInTheDocument`, `toHaveTextContent`, `toHaveAttribute`...).
- Build test data typed with the `@helpdesk/shared` types (`UserListItem`...), and use `Role.Admin` / `Role.Agent`, not string literals.
- Cover what the page shows for its data: each field, empty state, singular/plural, role-dependent parts (render with `user` as an agent where it matters). Dates are formatted in the runner's locale: build the expected text with the same `Intl.DateTimeFormat` options as the page.
- What component tests don't cover: loaders' and actions' redirects (unit tests with `authClient` mocked, see [Which tests to write](#which-tests-to-write)) and whether the API refuses a role (server tests).
- After writing a test, check that it can fail: break the behaviour it checks for a moment, see it fail, then restore it.

## Conventions

- TypeScript everywhere; strict mode. Use `import type` for type-only imports (`verbatimModuleSyntax` is on).
- Fixed sets of values in `@helpdesk/shared` are TypeScript string enums (`export enum TicketStatus { Open = 'open' }`); validate them with `z.enum(TheEnum)`. Prisma returns its enums as plain strings, which TypeScript won't assign to a shared enum: cast them (`ticket.status as TicketStatus`) and keep `enum-check.ts` in step. The client's `tsconfig.app.json` has no `erasableSyntaxOnly`, because enums are not erasable syntax.
- Relative imports in the server include the `.ts` extension (`./app.ts`).
- Client folders (`client/src/`):
  - `ui/`: components used by more than one page (shadcn's generated ones, `AppLayout`, `RouteError`, `ErrorAlert`, `TicketStatusBadge`...).
  - `hooks/`: hooks used by more than one page (`useCurrentUser`).
  - `pages/<page>/`: one folder per page: the page component, its tests, its loader/action module (`users.ts`), `queries/` for the `queryOptions` of the data it owns, and `components/` and `hooks/` for components and hooks only that page uses (create the folder when the first one is needed). When a second page needs one, move it to `ui/` or `hooks/`.
  - Page components (`*Page.tsx`) are presentational only: they lay out headings, text, links and components, and call no hooks (no `useSuspenseQuery`, `useParams`, `useCurrentUser`, `useForm`...), hold no state and define no handlers. Put that logic in a component in the page's `components/` folder (`TicketList`, `TicketDetails`, `UserList`, `LoginForm`, `WelcomeHeading`), or in a hook in its `hooks/` folder (`useTicketListParams`), and render the component from the page. Page tests still render the whole page.
  - Queries live with the page that owns the data; other pages import them from there (the ticket pages use `@/pages/users/queries/users` for the assignee list, and `ticketQuery` builds on `TICKETS_KEY` from `@/pages/tickets/queries/tickets`, so one invalidation refetches every ticket query).
  - `helpers/`: non-React helpers (`api`, `authClient`, `queryClient`, `session`, `format`, `utils`). `test/`: test helpers.
  - `contexts/`: React contexts, if one is ever needed (none so far). Prefer loaders, TanStack Query and `useCurrentUser()` for shared data.
  - Import across folders with `@/` (`@/ui/button`, `@/pages/users/components/UserForm`); a page never imports another page's components or hooks (its queries are fine).
- React component files are named after their component in PascalCase (`AppLayout.tsx`, `LoginPage.tsx`). Exception: shadcn's generated files in `client/src/ui/` keep the lowercase names its CLI writes (`button.tsx`).
- Prettier style: no semicolons, single quotes. Files use LF line endings (`.gitattributes`).
- Linting is oxlint, not ESLint (typescript-eslint does not support TypeScript 7).
- Validate request input in routers with `validate(schema, req.body, res)` from `server/src/validation.ts` (also for `req.query`): it returns the parsed data, or answers 400 `ApiError` with the first validation message and returns `undefined`, so the handler does `const data = validate(...); if (!data) return`. Don't call `safeParse` in handlers. Answer other errors with `sendError(res, status, message)` from the same file (an `ApiError` body).
- Integer ids in URLs (`:id` of a ticket, and of any later autoincrement model): parse them with `parseIntId(req.params.id)` from `server/src/route-params.ts`, never `Number()` / `parseInt()`. It accepts only plain digits from 1 to PostgreSQL's `integer` maximum and returns `null` otherwise; answer `null` with the same 404 as a missing row (`TICKET_NOT_FOUND` for tickets), so a malformed id never reaches the database.
- Nested resources get their own router mounted at the nested path with `Router({ mergeParams: true })`, like `createRepliesRouter()` in `server/src/replies-router.ts` at `/api/tickets/:id/replies`. Type the parent's params on the route (`router.post<'/', { id: string }>(...)`), and mount the nested router **before** its parent's in `createApp()` so `requireAuth` runs once.
- Express 5 forwards errors thrown in async handlers to the error handler; don't wrap handlers in try/catch just to call `next(err)`.
- Server tests use `bun:test` and start the app on port 0.
- Client component tests: Vitest with React Testing Library; see [Component tests](#component-tests). Add or update them when building or changing a page or component. They are the default way to test the client; see [Which tests to write](#which-tests-to-write).
- End-to-end tests: Playwright in `e2e/`. How the e2e stack and tests work is in `.claude/agents/e2e-test-writer.md`. `bun run test` doesn't run them. Running `test:e2e` or `e2e:reset` wipes the `helpdesk_test` database, and Prisma refuses that from an AI agent without the user's consent: always ask first.
- Writing e2e tests: delegate to the `e2e-test-writer` subagent (Agent tool, `subagent_type: "e2e-test-writer"`) rather than writing them in the main conversation. Use it when the user asks for e2e, browser or Playwright tests, or when [Which tests to write](#which-tests-to-write) says a behaviour needs one. Tell it which cases the component and server tests already cover, so it doesn't repeat them.
  - In the prompt, say what to cover: the flow or page, its routes, which roles can and can't use it, and the expected results (redirects, messages, API refusals). Name files that changed if the tests are for new work. The subagent starts without this conversation's context.
  - If the user has agreed to the test database being reset, quote their consent message exactly in the prompt, so the subagent can run the tests. Otherwise it writes and checks them but doesn't run them, and returns the command to run.
  - When it reports back: tell the user which tests were added and what they cover, whether they ran and passed, and any app bugs it found. Check any seed changes it made to `server/src/reset-test-db.ts` and `server/.env.e2e.example`. If it added new e2e credentials, remind the user to add them to their own `server/.env.e2e`.
  - Don't change app code to make a failing e2e test pass without the user agreeing that the app, not the test, is wrong.
- Use Bun for everything: `bun add`, `bun run`, `bun test`, `bunx`. Not npm, npx or node. (Exceptions: the Playwright runner and the client's Vitest run on Node, started through `bun run test:e2e` / `bun run test:component`.)
- Security reviews: the `security-reviewer` subagent (`.claude/agents/security-reviewer.md`) is read-only and reports findings by severity. Use it before merging changes to auth, roles, API routes, email ingestion or AI features. Open items from the last review are task 1.17 in `implementation-plan.md`.
  - Accepted, not to fix: in `POST` / `PATCH /api/users` the duplicate-email check and the write are separate steps, so two saves of the same email at the same moment would give the second a 500 instead of a 409 (the unique index still blocks the duplicate). There is one admin, the only user of these routes, so this is accepted.
## Local environment

- Client dev server: port 5173 (Vite moves to the next free port if it is taken, but then sign-in fails with "Invalid origin" unless `CLIENT_ORIGIN` matches the port). API: port 3000. The client proxies `/api` to the API in development.
- Database in use: the locally installed PostgreSQL 19 on port 5432, database `helpdesk`. `DATABASE_URL` is in `server/.env` (copy from `server/.env.example`). End-to-end tests use database `helpdesk_test` on the same server (`server/.env.e2e`).
- Users in the development database: the seeded admin (`SEED_EMAIL` in `server/.env`) and an agent, `agent@example.com`, for trying agent-only behaviour. Create more agents from the Users page, or from a script with the internal-adapter pattern in `seed.ts`.
- Alternative, Docker Compose (Docker is not installed on this machine yet): host port **5433**, user, password and database `helpdesk`. PostgreSQL 18 images store data under `/var/lib/postgresql`, not `.../data`.
- Bun auto-loads `.env` files; no dotenv package needed. Never commit `.env` files.
- Windows machine: if `bun` is not on PATH in a shell, it is at `%USERPROFILE%\.bun\bin\bun.exe`.

## Product decisions already made

- Ticket statuses: Open, Resolved, Closed for agents; New and Processing only while the AI tries to auto-resolve a ticket from email (hidden from the list). Categories: General Question, Technical Question, Refund Request. One category per ticket.
- Roles: admin and agent. One admin is created at deployment by a seed script; only the admin creates agents. No public sign-up.
- Auth: Better Auth with database sessions (cookie cache off).
- AI replies start as drafts an agent reviews and sends; automatic sending is a later, optional phase.
