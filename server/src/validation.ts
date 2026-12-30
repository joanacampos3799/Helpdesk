import type { Response } from 'express'
import type * as z from 'zod'
import type { ApiError } from '@helpdesk/shared'

/**
 * Parses request input (`req.body`, or `req.query`) with `schema`. Returns
 * the parsed data, or answers 400 with the first validation message and
 * returns `undefined`; the handler then just returns:
 *
 *   const changes = validate(updateTicketSchema, req.body, res)
 *   if (!changes) return
 */
export function validate<T extends z.ZodType>(
  schema: T,
  body: unknown,
  res: Response,
): z.output<T> | undefined {
  const parsed = schema.safeParse(body)
  if (parsed.success) return parsed.data
  const error: ApiError = {
    error: parsed.error.issues[0]?.message ?? 'Invalid request.',
  }
  res.status(400).json(error)
  return undefined
}

/** Answers `status` with an `ApiError` body. */
export function sendError(res: Response, status: number, error: string) {
  const body: ApiError = { error }
  res.status(status).json(body)
}
