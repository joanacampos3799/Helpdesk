import { useEffect, useId } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlertIcon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { useFetcher } from 'react-router'
import type * as z from 'zod'
import { createUserSchema, updateUserSchema } from '@helpdesk/shared'
import type { UpdateUserRequest, UserListItem } from '@helpdesk/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { DialogClose, DialogFooter } from '@/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import type { UserActionData } from '@/routes/users'

/**
 * Name, email and password form for a user.
 * - Without `user`: creates an agent, through the /users route's
 *   `createUserAction`. Every field is required.
 * - With `user`: edits that user, through the /users/:userId route's
 *   `updateUserAction`. The fields start with their data; the password starts
 *   empty, and left empty it isn't changed.
 * `onSaved` runs once the action succeeds. Render it inside a `Dialog`: its
 * Cancel button is a `DialogClose`.
 */
export function UserForm({
  user,
  onSaved,
}: {
  user?: UserListItem
  onSaved: () => void
}) {
  const editing = user !== undefined
  const id = useId()
  const fetcher = useFetcher<UserActionData>()
  const submitting = fetcher.state !== 'idle'
  const error = fetcher.data?.ok === false ? fetcher.data.error : null

  // Creating needs a password; the edit schema also allows an empty one.
  // Both produce the same shape, so one form type covers both.
  const schema: z.ZodType<UpdateUserRequest, UpdateUserRequest> = editing
    ? updateUserSchema
    : createUserSchema
  const form = useForm<UpdateUserRequest>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: user?.name ?? '',
      email: user?.email ?? '',
      password: '',
    },
  })

  // Tell the parent once the action has saved the user (and refetched the list).
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.ok) onSaved()
  }, [fetcher.state, fetcher.data, onSaved])

  // React Hook Form validates; valid values go to the route's action. An
  // empty password isn't sent, so an edit keeps the current one.
  function onSubmit({ name, email, password }: UpdateUserRequest) {
    return fetcher.submit(
      password ? { name, email, password } : { name, email },
      {
        method: editing ? 'patch' : 'post',
        action: editing ? `/users/${encodeURIComponent(user.id)}` : '/users',
      },
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                {...field}
                id={`${id}-name`}
                autoComplete="off"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
              <Input
                {...field}
                id={`${id}-email`}
                type="email"
                autoComplete="off"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="password"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
              <Input
                {...field}
                id={`${id}-password`}
                type="password"
                autoComplete="new-password"
                aria-invalid={fieldState.invalid}
                aria-describedby={editing ? `${id}-password-hint` : undefined}
              />
              {editing && (
                <FieldDescription id={`${id}-password-hint`}>
                  Leave empty to keep the current password.
                </FieldDescription>
              )}
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>
              {editing
                ? 'Could not save the user'
                : 'Could not create the user'}
            </AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button type="submit" disabled={submitting}>
            {submitting && <Spinner />}
            {editing
              ? submitting
                ? 'Saving…'
                : 'Save changes'
              : submitting
                ? 'Creating…'
                : 'Create user'}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
