// Types shared by the client and the server.

export interface HealthResponse {
  status: 'ok' | 'error'
  database: 'ok' | 'unreachable'
  timestamp: string
}

export interface ApiError {
  error: string
}
