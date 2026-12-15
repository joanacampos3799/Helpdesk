import { isRouteErrorResponse, useRouteError } from 'react-router'

/** Shown in place of a route when its loader, action or component throws. */
export function RouteError() {
  const error = useRouteError()

  let message = 'Something went wrong.'
  if (isRouteErrorResponse(error))
    message = `${error.status} ${error.statusText}`
  else if (error instanceof Error) message = error.message

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-2 p-4 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground">{message}</p>
      <a href="/" className="text-sm underline underline-offset-4">
        Go to the home page
      </a>
    </main>
  )
}
