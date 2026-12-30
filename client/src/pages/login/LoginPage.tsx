import { LoginForm } from '@/pages/login/components/LoginForm'
import { Logo } from '@/ui/Logo'

/**
 * Sign in. On wide screens a sky-blue panel on the left shows the logo, a
 * line about the app and a short example exchange; the form is on the right.
 * On narrow screens only the logo and the form show.
 */
export function LoginPage() {
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <section
        aria-hidden
        className="hidden flex-col justify-between gap-12 bg-primary p-12 text-primary-foreground lg:flex xl:p-16"
      >
        <div className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
          <Logo className="size-8 [&_circle]:fill-background" />
          Helpdesk
        </div>
        <p className="max-w-[11ch] text-6xl leading-[0.98] font-extrabold tracking-tighter xl:text-7xl">
          Every student question in one place.
        </p>
        <div className="flex max-w-md flex-col gap-3 text-[15px] leading-snug">
          <p className="self-start rounded-[4px_18px_18px_18px] bg-background px-4 py-3">
            My certificate has my name spelled wrong. Can you fix it?
          </p>
          <p className="self-end rounded-[18px_4px_18px_18px] bg-ai px-4 py-3 text-ai-foreground">
            Done. Your new certificate is on your profile.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-12 sm:px-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <div className="flex items-center gap-2 text-lg font-extrabold tracking-tight lg:hidden">
            <Logo />
            Helpdesk
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-4xl leading-tight font-extrabold tracking-tight">
              Sign in to Helpdesk
            </h1>
            <p className="text-muted-foreground">
              Use the email and password your admin gave you.
            </p>
          </div>
          <LoginForm />
          <p className="text-sm text-muted-foreground">
            Forgot your password? Ask your admin to set a new one.
          </p>
        </div>
      </section>
    </main>
  )
}
