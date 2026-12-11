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

## Getting started

```sh
bun install
cp server/.env.example server/.env
bun run dev
```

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
| `bun run format` | Formats with Prettier |
