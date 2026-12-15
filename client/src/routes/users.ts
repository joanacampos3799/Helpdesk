import { queryOptions } from '@tanstack/react-query'
import axios from 'axios'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import type * as z from 'zod'
import { createUserSchema, updateUserSchema } from '@helpdesk/shared'
import type {
  ApiError,
  CreateUserResponse,
  UpdateUserResponse,
  UsersResponse,
} from '@helpdesk/shared'
import { api, throwRouteError } from '@/lib/api'
import { queryClient } from '@/lib/query-client'

/** GET /api/users (admin only). Shared by the loader and `UsersPage`. */
export const usersQuery = queryOptions({
  queryKey: ['users'],
  queryFn: async ({ signal }) =>
    (await api.get<UsersResponse>('/users', { signal })).data,
})

/**
 * Loader of the admin-only /users page: fills the query cache before the page
 * renders (cached data is used as is; the page refetches it when stale). The
 * API checks the role itself; on 401 or 403, follow its answer.
 */
export async function usersLoader({ request }: LoaderFunctionArgs) {
  try {
    await queryClient.query({ ...usersQuery, staleTime: 'static' })
  } catch (error) {
    throwRouteError(error, request)
  }
  return null
}

/** What the create and edit actions return to the user form's fetcher. */
export type UserActionData = { ok: true } | { ok: false; error: string }

/** The form's fields; a field the form didn't send is `undefined`. */
function userFields(form: FormData) {
  const field = (name: string) => {
    const value = form.get(name)
    return typeof value === 'string' ? value : undefined
  }
  return {
    name: field('name'),
    email: field('email'),
    password: field('password'),
  }
}

/** The form's first validation message, for fields the schema rejected. */
function invalidFields(error: z.ZodError): UserActionData {
  return {
    ok: false,
    error: error.issues[0]?.message ?? 'Check the user details.',
  }
}

/**
 * Sends a user change to the API, then refetches the user list so the page
 * shows it. 400 (invalid details), 404 (user gone) and 409 (email taken) come
 * back as the API's message for the form; 401 and 403 go to login or home,
 * anything else to the error page.
 */
async function saveUser(
  request: Request,
  send: () => Promise<unknown>,
): Promise<UserActionData> {
  try {
    await send()
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : null
    if (
      axios.isAxiosError<ApiError>(error) &&
      (status === 400 || status === 404 || status === 409)
    ) {
      return {
        ok: false,
        error: error.response?.data?.error ?? 'Could not save the user.',
      }
    }
    throwRouteError(error, request)
  }

  await queryClient.invalidateQueries({ queryKey: usersQuery.queryKey })
  return { ok: true }
}

/**
 * Action of the /users page: creates an agent (POST /api/users). The create
 * dialog submits here with a fetcher and closes itself when `ok` is true.
 */
export async function createUserAction({
  request,
}: ActionFunctionArgs): Promise<UserActionData> {
  // The form validates first with the same schema (from @helpdesk/shared,
  // which the server uses too); this catches submissions that skipped it.
  const parsed = createUserSchema.safeParse(
    userFields(await request.formData()),
  )
  if (!parsed.success) return invalidFields(parsed.error)
  return saveUser(request, () =>
    api.post<CreateUserResponse>('/users', parsed.data),
  )
}

/**
 * Action of the /users/:userId route (through `userAction`): changes a user
 * (PATCH /api/users/:id). Without a password the current one is kept.
 */
export async function updateUserAction({
  request,
  params,
}: ActionFunctionArgs): Promise<UserActionData> {
  const parsed = updateUserSchema.safeParse(
    userFields(await request.formData()),
  )
  if (!parsed.success) return invalidFields(parsed.error)
  const { password, ...details } = parsed.data
  return saveUser(request, () =>
    api.patch<UpdateUserResponse>(
      `/users/${encodeURIComponent(params.userId ?? '')}`,
      password ? { ...details, password } : details,
    ),
  )
}

/**
 * Action of the /users/:userId route: soft-deletes the user
 * (DELETE /api/users/:id). The API refuses the admin with a 400 message.
 */
export async function deleteUserAction({
  request,
  params,
}: ActionFunctionArgs): Promise<UserActionData> {
  return saveUser(request, () =>
    api.delete(`/users/${encodeURIComponent(params.userId ?? '')}`),
  )
}

/**
 * The /users/:userId route's one action: the edit form submits with PATCH,
 * the delete dialog with DELETE.
 */
export async function userAction(
  args: ActionFunctionArgs,
): Promise<UserActionData> {
  switch (args.request.method.toUpperCase()) {
    case 'PATCH':
      return updateUserAction(args)
    case 'DELETE':
      return deleteUserAction(args)
    default:
      throw new Response('Method not allowed', { status: 405 })
  }
}
