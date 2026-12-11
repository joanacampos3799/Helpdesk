import express from 'express'
import type { ErrorRequestHandler } from 'express'
import type { ApiError, HealthResponse } from '@helpdesk/shared'

export interface AppDependencies {
  /** Resolves if the database answers, rejects otherwise. */
  checkDatabase: () => Promise<void>
}

export function createApp({ checkDatabase }: AppDependencies) {
  const app = express()

  app.use(express.json())

  app.get('/api/health', async (_req, res) => {
    let database: HealthResponse['database'] = 'ok'
    try {
      await checkDatabase()
    } catch (err) {
      console.error('Health check: database unreachable', err)
      database = 'unreachable'
    }

    const body: HealthResponse = {
      status: database === 'ok' ? 'ok' : 'error',
      database,
      timestamp: new Date().toISOString(),
    }
    res.status(database === 'ok' ? 200 : 503).json(body)
  })

  // Unknown API routes return JSON instead of Express's default HTML page.
  app.use('/api', (_req, res) => {
    const body: ApiError = { error: 'Not found' }
    res.status(404).json(body)
  })

  // Express 5 forwards errors thrown in async handlers here automatically.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err)
    const body: ApiError = { error: 'Internal server error' }
    res.status(500).json(body)
  }
  app.use(errorHandler)

  return app
}
