import { TicketDetails } from '@/pages/ticket/components/TicketDetails'
import { BackLink } from '@/ui/BackLink'

/** One ticket, with a link back to the list. */
export function TicketPage() {
  return (
    <div className="flex flex-col gap-6">
      <BackLink to="/tickets">All tickets</BackLink>
      <TicketDetails />
    </div>
  )
}
