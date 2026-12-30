import axios from 'axios'
import type * as z from 'zod'
import type { ApiError } from '@helpdesk/shared'
import { throwRouteError } from '@/helpers/api'

/** What a form's action returns to its fetcher. */
export type ActionResult = { ok: true } | { ok: false; error: string }

/** The first validation message, for values the schema rejected. */
export function invalidResult(
  error: z.ZodError,
  fallback = 'Check the details.',
): Extract<ActionResult, { ok: false }> {
  return { ok: false, error: error.issues[0]?.message ?? fallback }
}

/**
 * Sends a change to the API from an action. Answers with one of
 * `inlineStatuses` come back as the API's message, for the form to show;
 * anything else goes through `throwRouteError` (401 → login, 403 → home,
 * otherwise the error page).
 */
export async function sendChange(
  request: Request,
  send: () => Promise<unknown>,
  {
    fallback,
    inlineStatuses = [400, 404, 409],
  }: { fallback: string; inlineStatuses?: number[] },
): Promise<ActionResult> {
  try {
    await send()
    return { ok: true }
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : null
    if (
      axios.isAxiosError<ApiError>(error) &&
      status != null &&
      inlineStatuses.includes(status)
    ) {
      return { ok: false, error: error.response?.data?.error ?? fallback }
    }
    throwRouteError(error, request)
  }
}
