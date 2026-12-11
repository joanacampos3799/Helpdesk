# Helpdesk

AI-powered ticket management system. See `project-scope.md`, `tech-stack.md` and `implementation-plan.md`.

## Structure

```
client/   React + Vite + TypeScript frontend
server/   Express + TypeScript API, run with Bun
shared/   Types used by both client and server
```

This is a Bun workspace: one `bun install` at the root installs everything.

## Requirements

- [Bun](https://bun.com)
- [Docker](https://www.docker.com/products/docker-desktop/) with Docker Compose, for the local PostgreSQL database

## Getting started

```sh
bun install
cp server/.env.example server/.env
bun run db:up
bun run dev
```

## Database

`compose.yaml` runs PostgreSQL 18 for local development.

- Host port **5433** (not 5432, to avoid clashing with a locally installed PostgreSQL). Change it with `POSTGRES_PORT`.
- User, password and database are all `helpdesk` by default. Override them with `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` in a root `.env` file, and update `DATABASE_URL` in `server/.env` to match.
- Data is kept in the `postgres-data` Docker volume between restarts. To delete it and start fresh: `docker compose down -v`.

- Client: http://localhost:5173
- API: http://localhost:3000 (the client proxies `/api` to it in development)

## Scripts (run from the root)

| Command | What it does |
|---|---|
| `bun run dev` | Starts client and server together, with reload on change |
| `bun run build` | Type-checks and builds the client into `client/dist` |
| `bun run start` | Starts the server |
| `bun run test` | Runs the tests (`bun test`) |
| `bun run typecheck` | Type-checks every package |
| `bun run lint` | Lints with oxlint |
| `bun run db:up` | Starts PostgreSQL and waits until it is ready |
| `bun run db:down` | Stops PostgreSQL (data is kept) |
| `bun run db:logs` | Follows the PostgreSQL logs |
| `bun run format` | Formats with Prettier |
