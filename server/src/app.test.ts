import { afterEach, describe, expect, test } from 'bun:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { HealthResponse } from '@helpdesk/shared'
import { createApp, type AppDependencies } from './app.ts'

let server: Server | undefined

async function start(deps: AppDependencies): Promise<string> {
  server = await new Promise<Server>((resolve) => {
    const s = createApp(deps).listen(0, () => resolve(s))
  })
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

afterEach(() => {
  server?.close()
  server = undefined
})

const databaseUp: AppDependencies = { checkDatabase: async () => {} }
const databaseDown: AppDependencies = {
  checkDatabase: async () => {
    throw new Error('connection refused')
  },
}

describe('GET /api/health', () => {
  test('returns 200 when the database answers', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as HealthResponse
    expect(body.status).toBe('ok')
    expect(body.database).toBe('ok')
    expect(typeof body.timestamp).toBe('string')
  })

  test('returns 503 when the database is unreachable', async () => {
    const baseUrl = await start(databaseDown)
    const res = await fetch(`${baseUrl}/api/health`)
    expect(res.status).toBe(503)
    const body = (await res.json()) as HealthResponse
    expect(body.status).toBe('error')
    expect(body.database).toBe('unreachable')
  })
})

describe('unknown API route', () => {
  test('returns a JSON 404', async () => {
    const baseUrl = await start(databaseUp)
    const res = await fetch(`${baseUrl}/api/does-not-exist`)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Not found' })
  })
})
