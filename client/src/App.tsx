import { useEffect, useState } from 'react'
import type { HealthResponse } from '@helpdesk/shared'

type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; data: HealthResponse }
  | { kind: 'error'; message: string }

export default function App() {
  const [health, setHealth] = useState<HealthState>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/health', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Request failed with status ${res.status}`)
        const data = (await res.json()) as HealthResponse
        setHealth({ kind: 'ok', data })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const message = err instanceof Error ? err.message : String(err)
        setHealth({ kind: 'error', message })
      })

    return () => controller.abort()
  }, [])

  return (
    <main className="container">
      <h1>Helpdesk</h1>
      <p>
        API status: {health.kind === 'loading' && <span>checking…</span>}
        {health.kind === 'ok' && (
          <span className="ok">{health.data.status}</span>
        )}
        {health.kind === 'error' && (
          <span className="error">unreachable ({health.message})</span>
        )}
      </p>
    </main>
  )
}
