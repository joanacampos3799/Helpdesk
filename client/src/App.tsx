import { useEffect, useState } from 'react'
import type { HealthResponse } from '@helpdesk/shared'

type HealthState =
  | { kind: 'loading' }
  | { kind: 'loaded'; data: HealthResponse }
  | { kind: 'error'; message: string }

export default function App() {
  const [health, setHealth] = useState<HealthState>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/health', { signal: controller.signal })
      .then(async (res) => {
        // 503 still carries a health body (the database is down, the API is up).
        if (!res.ok && res.status !== 503) {
          throw new Error(`Request failed with status ${res.status}`)
        }
        const data = (await res.json()) as HealthResponse
        setHealth({ kind: 'loaded', data })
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
      {health.kind === 'loading' && <p>Checking API…</p>}
      {health.kind === 'error' && (
        <p>
          API: <span className="error">unreachable ({health.message})</span>
        </p>
      )}
      {health.kind === 'loaded' && (
        <>
          <p>
            API: <span className="ok">ok</span>
          </p>
          <p>
            Database:{' '}
            <span className={health.data.database === 'ok' ? 'ok' : 'error'}>
              {health.data.database}
            </span>
          </p>
        </>
      )}
    </main>
  )
}
