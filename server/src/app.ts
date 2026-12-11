import express from 'express'
import type { ErrorRequestHandler } from 'express'
import type { ApiError, HealthResponse } from '@helpdesk/shared'

export function createApp() {
  const app = express()

  app.use(express.json())

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = {
      status: 'ok',
      timestamp: new Date().toISOString(),
    }
    res.json(body)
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
