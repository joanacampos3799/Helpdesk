import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import {
  useActionData,
  useNavigation,
  useSearchParams,
  useSubmit,
} from 'react-router'
import { loginSchema } from '@/routes/auth'
import type { LoginActionData, LoginValues } from '@/routes/auth'

const inputClass =
  'h-9 w-full rounded-md border border-neutral-200 px-3 text-sm shadow-xs outline-none focus-visible:border-neutral-400 focus-visible:ring-3 focus-visible:ring-neutral-300/50 aria-invalid:border-red-600 aria-invalid:ring-red-600/20'

export function LoginPage() {
  const actionData = useActionData<LoginActionData>()
  const navigation = useNavigation()
  const submit = useSubmit()
  const [searchParams] = useSearchParams()
  const submitting = navigation.state !== 'idle'

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  // React Hook Form validates; valid values go to the route's loginAction.
  function onSubmit(values: LoginValues) {
    return submit(
      { ...values, redirectTo: searchParams.get('redirectTo') ?? '/' },
      { method: 'post' },
    )
  }

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-xl border border-neutral-200 p-6 shadow-sm">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold">Sign in to Helpdesk</h1>
          <p className="text-sm text-neutral-500">
            Use the email and password your admin gave you.
          </p>
        </div>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-5"
        >
          <Controller
            name="email"
            control={form.control}
            render={({ field, fieldState }) => (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="login-email"
                  className={`text-sm font-medium ${fieldState.invalid ? 'text-red-600' : ''}`}
                >
                  Email
                </label>
                <input
                  {...field}
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={fieldState.invalid}
                  className={inputClass}
                />
                {fieldState.error && (
                  <p role="alert" className="text-sm text-red-600">
                    {fieldState.error.message}
                  </p>
                )}
              </div>
            )}
          />
          <Controller
            name="password"
            control={form.control}
            render={({ field, fieldState }) => (
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="login-password"
                  className={`text-sm font-medium ${fieldState.invalid ? 'text-red-600' : ''}`}
                >
                  Password
                </label>
                <input
                  {...field}
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={fieldState.invalid}
                  className={inputClass}
                />
                {fieldState.error && (
                  <p role="alert" className="text-sm text-red-600">
                    {fieldState.error.message}
                  </p>
                )}
              </div>
            )}
          />
          {actionData?.error && (
            <p role="alert" className="text-sm text-red-600">
              {actionData.error}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="h-9 rounded-md bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400 disabled:pointer-events-none disabled:opacity-50"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  )
}
