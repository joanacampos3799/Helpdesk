import type { FetcherWithComponents } from 'react-router'
import { ErrorAlert } from '@/ui/ErrorAlert'
import type { TicketActionData } from '@/pages/ticket/ticket'

/** The API's message when `ticketAction` refused the fetcher's last change. */
export function TicketSaveError({
  fetcher,
}: {
  fetcher: FetcherWithComponents<TicketActionData>
}) {
  if (fetcher.state !== 'idle' || fetcher.data?.ok !== false) return null
  return (
    <ErrorAlert title="Could not save the ticket" error={fetcher.data.error} />
  )
}
