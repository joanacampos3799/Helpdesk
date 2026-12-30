import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import {
  useActionData,
  useNavigation,
  useSearchParams,
  useSubmit,
} from 'react-router'
import { loginSchema } from '@/pages/login/login'
import type { LoginActionData, LoginValues } from '@/pages/login/login'
import { Button } from '@/ui/button'
import { ErrorAlert } from '@/ui/ErrorAlert'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/ui/field'
import { Input } from '@/ui/input'
import { Spinner } from '@/ui/spinner'

/**
 * Email and password form. React Hook Form validates; valid values go to the
 * route's loginAction, with the `redirectTo` from the URL.
 */
export function LoginForm() {
  const actionData = useActionData<LoginActionData>()
  const navigation = useNavigation()
  const submit = useSubmit()
  const [searchParams] = useSearchParams()
  const submitting = navigation.state !== 'idle'

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  function onSubmit(values: LoginValues) {
    return submit(
      { ...values, redirectTo: searchParams.get('redirectTo') ?? '/' },
      { method: 'post' },
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="login-email">Email</FieldLabel>
              <Input
                {...field}
                id="login-email"
                className="h-11 rounded-xl px-4 text-base"
                type="email"
                autoComplete="email"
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
              <FieldLabel htmlFor="login-password">Password</FieldLabel>
              <Input
                {...field}
                id="login-password"
                className="h-11 rounded-xl px-4 text-base"
                type="password"
                autoComplete="current-password"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <ErrorAlert title="Could not sign in" error={actionData?.error} />
        <Button
          type="submit"
          disabled={submitting}
          className="h-12 rounded-full text-base font-bold"
        >
          {submitting && <Spinner />}
          {submitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </FieldGroup>
    </form>
  )
}
