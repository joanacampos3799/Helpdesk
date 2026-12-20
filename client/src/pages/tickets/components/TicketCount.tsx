import { useSuspenseQuery } from '@tanstack/react-query'
import { useTicketListParams } from '@/pages/tickets/hooks/useTicketListParams'
import { ticketsQuery } from '@/pages/tickets/queries/tickets'

/** How many tickets match the URL's filters (all pages). */
export function TicketCount() {
  const { query } = useTicketListParams()
  const { data } = useSuspenseQuery(ticketsQuery(query))
  return (
    <p className="text-sm text-muted-foreground">
      {data.total === 1 ? '1 ticket' : `${data.total} tickets`}
    </p>
  )
}
