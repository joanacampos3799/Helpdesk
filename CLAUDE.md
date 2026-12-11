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

Before calling work done, run `typecheck`, `test`, `lint` and `format:check`, and make sure they pass.

## Conventions

- TypeScript everywhere; strict mode. Use `import type` for type-only imports (`verbatimModuleSyntax` is on).
- Relative imports in the server include the `.ts` extension (`./app.ts`).
- Prettier style: no semicolons, single quotes. Files use LF line endings (`.gitattributes`).
- Linting is oxlint, not ESLint (typescript-eslint does not support TypeScript 7).
- Express 5 forwards errors thrown in async handlers to the error handler; don't wrap handlers in try/catch just to call `next(err)`.
- Server tests use `bun:test` and start the app on port 0.
- Use Bun for everything: `bun add`, `bun run`, `bun test`, `bunx`. Not npm, npx or node.

## Local environment

- Client dev server: port 5173 (Vite moves to the next free port if it is taken). API: port 3000. The client proxies `/api` to the API in development.
- PostgreSQL (Docker Compose): host port **5433**, user, password and database `helpdesk`. `DATABASE_URL` is in `server/.env` (copy from `server/.env.example`). PostgreSQL 18 images store data under `/var/lib/postgresql`, not `.../data`.
- Bun auto-loads `.env` files; no dotenv package needed. Never commit `.env` files.
- Windows machine: if `bun` is not on PATH in a shell, it is at `%USERPROFILE%\.bun\bin\bun.exe`.

## Product decisions already made

- Ticket statuses: Open, Resolved, Closed. Categories: General Question, Technical Question, Refund Request. One category per ticket.
- Roles: admin and agent. One admin is created at deployment by a seed script; only the admin creates agents. No public sign-up.
- Auth: Better Auth with database sessions (cookie cache off).
- AI replies start as drafts an agent reviews and sends; automatic sending is a later, optional phase.
