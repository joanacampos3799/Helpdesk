/** Largest value PostgreSQL's `integer` holds. */
const MAX_INT_ID = 2_147_483_647

/**
 * An integer id from a URL parameter (e.g. a ticket's `:id`), or null if the
 * text can't be one: only plain digits without a leading zero, from 1 up to
 * PostgreSQL's `integer` maximum. Routers answer null as 404, the same as a
 * missing row, so a malformed id never reaches the database.
 *
 *   const id = parseIntId(req.params.id)
 *   if (id === null) return sendError(res, 404, TICKET_NOT_FOUND)
 */
export function parseIntId(value: string | undefined): number | null {
  if (value === undefined || !/^[1-9]\d{0,9}$/.test(value)) return null
  const id = Number(value)
  return id <= MAX_INT_ID ? id : null
}
