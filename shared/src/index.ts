// Types shared by the client and the server.

export interface HealthResponse {
  status: 'ok' | 'error'
  database: 'ok' | 'unreachable'
  timestamp: string
}

/** GET /api/me: the logged-in user. */
export interface MeResponse {
  user: {
    id: string
    name: string
    email: string
  }
}

export interface ApiError {
  error: string
}
