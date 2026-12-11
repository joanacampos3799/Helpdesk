// Types shared by the client and the server.

export interface HealthResponse {
  status: 'ok'
  timestamp: string
}

export interface ApiError {
  error: string
}
