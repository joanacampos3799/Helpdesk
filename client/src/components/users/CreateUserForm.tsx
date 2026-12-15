import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlertIcon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { useFetcher } from 'react-router'
import { createUserSchema } from '@helpdesk/shared'
import type { CreateUserRequest } from '@helpdesk/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { DialogClose, DialogFooter } from '@/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import type { CreateUserActionData } from '@/routes/users'

/**
 * Name, email and password form for a new agent. Valid values go to the
 * /users route's `createUserAction`; `onCreated` runs once the user exists.
 * Render it inside a `Dialog`: its Cancel button is a `DialogClose`.
 */
export function CreateUserForm({ onCreated }: { onCreated: () => void }) {
  const fetcher = useFetcher<CreateUserActionData>()
  const submitting = fetcher.state !== 'idle'
  const error = fetcher.data?.ok === false ? fetcher.data.error : null

  const form = useForm<CreateUserRequest>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { name: '', email: '', password: '' },
  })

  // Tell the parent once the action has created the user (and refetched the list).
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.ok) onCreated()
  }, [fetcher.state, fetcher.data, onCreated])

  // React Hook Form validates; valid values go to the route's createUserAction.
  function onSubmit(values: CreateUserRequest) {
    return fetcher.submit(values, { method: 'post', action: '/users' })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="create-user-name">Name</FieldLabel>
              <Input
                {...field}
                id="create-user-name"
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
              <FieldLabel htmlFor="create-user-email">Email</FieldLabel>
              <Input
                {...field}
                id="create-user-email"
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
              <FieldLabel htmlFor="create-user-password">Password</FieldLabel>
              <Input
                {...field}
                id="create-user-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Could not create the user</AlertTitle>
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
            {submitting ? 'Creating…' : 'Create user'}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
