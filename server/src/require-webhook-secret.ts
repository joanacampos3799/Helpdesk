import { createHash, timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'
import type { ApiError } from '@helpdesk/shared'

/** Header that carries the shared secret on webhook requests. */
export const WEBHOOK_SECRET_HEADER = 'x-webhook-secret'

/** Shortest secret accepted, so it can't be guessed. */
export const WEBHOOK_SECRET_MIN_LENGTH = 32

const digest = (value: string) => createHash('sha256').update(value).digest()

/**
 * Middleware for webhooks called by other services (not by signed-in users):
 * lets a request through only if its `X-Webhook-Secret` header equals
 * `secret`, otherwise answers 401. Without a secret configured it refuses
 * every request with 503, so a missing setting never leaves the route open.
 *
 * The values are compared as SHA-256 digests with `timingSafeEqual`, so the
 * response time reveals neither the secret's characters nor its length.
 */
export function createRequireWebhookSecret(
  secret: string | undefined,
): RequestHandler {
  if (secret !== undefined && secret.length < WEBHOOK_SECRET_MIN_LENGTH) {
    throw new Error(
      `WEBHOOK_SECRET must be at least ${WEBHOOK_SECRET_MIN_LENGTH} characters.`,
    )
  }
  const expected = secret === undefined ? undefined : digest(secret)

  return (req, res, next) => {
    if (!expected) {
      const body: ApiError = { error: 'Webhook is not configured.' }
      res.status(503).json(body)
      return
    }
    const given = req.get(WEBHOOK_SECRET_HEADER)
    if (!given || !timingSafeEqual(digest(given), expected)) {
      const body: ApiError = { error: 'Invalid webhook secret.' }
      res.status(401).json(body)
      return
    }
    next()
  }
}
