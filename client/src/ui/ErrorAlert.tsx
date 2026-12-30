import { CircleAlertIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'

/**
 * A failed action's message (e.g. from an action's `{ ok: false, error }`),
 * as a destructive alert under `title` ("Could not …"). Renders nothing
 * without an error, so it can be placed unconditionally:
 *
 *   <ErrorAlert title="Could not send the reply" error={error} />
 */
export function ErrorAlert({
  title,
  error,
}: {
  title: string
  error: string | null | undefined
}) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )
}
