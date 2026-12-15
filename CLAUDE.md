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
```

- Server: `createApp()` in `server/src/app.ts` builds the Express app; `server/src/index.ts` only starts it. Tests use `createApp()` directly.
- All API routes live under `/api`. Unknown `/api` routes return a JSON 404; errors go to one error handler that returns JSON.
- Types for API request and response bodies go in `shared/src/index.ts` so client and server agree.
- Database: Prisma 7 (stable 7.x; npm's `latest` tag points at an 8.0 release candidate, don't upgrade to it by accident). Schema in `server/prisma/schema.prisma`, config in `server/prisma.config.ts`, client created in `server/src/db.ts` with the `@prisma/adapter-pg` driver adapter. The generated client is in `server/src/generated/` (gitignored, never edit). Run the Prisma CLI through Bun (`bun --bun prisma`) so `server/.env` is loaded.
- `createApp()` takes its dependencies (such as `checkDatabase` and `auth`) as arguments, so tests can pass stubs instead of a real database.
- Auth: Better Auth, built by `createAuth()` in `server/src/auth.ts`; the Prisma-backed instance is `auth` in `server/src/db.ts`, tests use `memoryAdapter`. Its handler is mounted at `/api/auth/*splat` **before** `express.json()` (it reads the raw body). Email/password only, sign-up disabled, database sessions with cookie cache off. Auth tables (`user`, `session`, `account`, `verification`) are hand-written in `schema.prisma` to match Better Auth's core schema; update them if a plugin adds fields. Env: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CLIENT_ORIGIN`.
- Roles: `admin` and `agent`, stored in `user.role` (Prisma `enum Role`, default `agent`). No Better Auth admin plugin (removed, along with its ban columns): `role` is declared in `createAuth()` as a user additional field with `input: false`, so it is on `session.user` and clients cannot set it. The values must match in three places: the Prisma enum, the `Role` const object in `@helpdesk/shared` (use `Role.Admin` / `Role.Agent`, not string literals), and the field type in `auth.ts`. The seed creates the first admin (or promotes the `SEED_EMAIL` user).
- Protected routes use `requireAuth` (from `createRequireAuth(auth)` in `server/src/require-auth.ts`): 401 without a valid session, otherwise `res.locals.user` and `res.locals.session` are set.
- Client: React Router 8 in data mode. Routes are objects in `client/src/router.tsx` (`createBrowserRouter`), rendered by `RouterProvider` from `react-router/dom` in `main.tsx`; everything else is imported from `react-router` (there is no `react-router-dom`). Load data in route `loader`s and handle submissions in `action`s with `<Form>` / `useFetcher`, rather than `useEffect` + `useState`. Loaders run in the browser and call `/api`.
- Client auth: the Better Auth client in `client/src/lib/auth-client.ts` (`role` mirrored with `inferAdditionalFields`). Loaders and actions in `client/src/routes/auth.ts`: the protected parent route (id `app`, component `ProtectedRoute`) runs `sessionLoader`, which redirects to `/login?redirectTo=...` without a session; restrict pages by role by nesting them under `<ProtectedRoute roles={[Role.Admin]} />` (UI only: API routes must check the role too); `loginAction` signs in; sign out is a POST to `/logout`. Components under the layout get the user from `useCurrentUser()`. Loaders and actions live in `.ts` files, not component files, so component files export only components (fast refresh).
- Forms: React Hook Form with a Zod schema (`zodResolver` from `@hookform/resolvers/zod`, `import * as z from 'zod'`, Zod 4) and shadcn's `Field` components with `Controller`, following `LoginPage.tsx`. On a valid submit, pass the values to the route action with `useSubmit()`; the action parses the same schema again with `safeParse`. Keep the schema next to the action, in the route's `.ts` file.
- UI: Tailwind CSS 4 (Vite plugin) and shadcn/ui (Radix base, `client/components.json`). Generated components are in `client/src/components/ui/` and import `cn` from the `cn` package. Add more with `bunx --bun shadcn@latest add <name>` from `client/`; `shadcn init` prompts interactively, so don't run it. Import alias `@/` → `client/src/`.

## Commands (run from the root)

| Command | Purpose |
|---|---|
| `bun install` | Install all workspace dependencies |
| `bun run dev` | Start client and server with reload |
| `bun run test` | Run tests (`bun test` in each workspace) |
| `bun run typecheck` | Type-check every workspace |
| `bun run lint` | Lint with oxlint |
| `bun run format` / `format:check` | Format / check with Prettier |
| `bun run build` | Build the client |
| `bun run db:up` / `db:down` / `db:logs` | Local PostgreSQL via Docker Compose |
| `bun run db:migrate` | Create and apply a migration after changing `schema.prisma` |
| `bun run db:generate` | Regenerate the Prisma client (also runs on `bun install`) |
| `bun run db:deploy` / `db:studio` | Apply migrations without creating new ones / open Prisma Studio |
| `bun run db:seed` | Create the first user from `SEED_EMAIL` / `SEED_PASSWORD` / `SEED_NAME` (skips if it exists) |

Before calling work done, run `typecheck`, `test`, `lint` and `format:check`, and make sure they pass.

## Conventions

- TypeScript everywhere; strict mode. Use `import type` for type-only imports (`verbatimModuleSyntax` is on).
- Relative imports in the server include the `.ts` extension (`./app.ts`).
- React component files are named after their component in PascalCase (`AppLayout.tsx`, `LoginPage.tsx`). Exception: shadcn's generated files in `client/src/components/ui/` keep the lowercase names its CLI writes (`button.tsx`).
- Prettier style: no semicolons, single quotes. Files use LF line endings (`.gitattributes`).
- Linting is oxlint, not ESLint (typescript-eslint does not support TypeScript 7).
- Express 5 forwards errors thrown in async handlers to the error handler; don't wrap handlers in try/catch just to call `next(err)`.
- Server tests use `bun:test` and start the app on port 0.
- Use Bun for everything: `bun add`, `bun run`, `bun test`, `bunx`. Not npm, npx or node.

## Local environment

- Client dev server: port 5173 (Vite moves to the next free port if it is taken, but then sign-in fails with "Invalid origin" unless `CLIENT_ORIGIN` matches the port). API: port 3000. The client proxies `/api` to the API in development.
- Database in use: the locally installed PostgreSQL 19 on port 5432, database `helpdesk`. `DATABASE_URL` is in `server/.env` (copy from `server/.env.example`).
- Alternative, Docker Compose (Docker is not installed on this machine yet): host port **5433**, user, password and database `helpdesk`. PostgreSQL 18 images store data under `/var/lib/postgresql`, not `.../data`.
- Bun auto-loads `.env` files; no dotenv package needed. Never commit `.env` files.
- Windows machine: if `bun` is not on PATH in a shell, it is at `%USERPROFILE%\.bun\bin\bun.exe`.

## Product decisions already made

- Ticket statuses: Open, Resolved, Closed. Categories: General Question, Technical Question, Refund Request. One category per ticket.
- Roles: admin and agent. One admin is created at deployment by a seed script; only the admin creates agents. No public sign-up.
- Auth: Better Auth with database sessions (cookie cache off).
- AI replies start as drafts an agent reviews and sends; automatic sending is a later, optional phase.
