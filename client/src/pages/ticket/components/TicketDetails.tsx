import { useParams } from 'react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { TicketHeader } from '@/pages/ticket/components/TicketHeader'
import { TicketMessage } from '@/pages/ticket/components/TicketMessage'
import { TicketReplies } from '@/pages/ticket/components/TicketReplies'
import { TicketSummary } from '@/pages/ticket/components/TicketSummary'
import { UpdateTicket } from '@/pages/ticket/components/UpdateTicket'
import { ticketQuery } from '@/pages/ticket/queries/ticket'

/**
 * The ticket the URL names. Left: title, sender, dates, its message, the
 * "Summarize" button (AI summary), and the reply thread with a box for a new
 * reply.
 * Right ("Ticket properties"): status, category and assignee, each saved as
 * soon as it changes.
 */
export function TicketDetails() {
  const { ticketId = '' } = useParams()
  // Already in the cache: ticketLoader fetched it before this rendered.
  const {
    data: { ticket },
  } = useSuspenseQuery(ticketQuery(ticketId))

  return (
    // Two columns on wide screens: the ticket on the left, its status,
    // category and assignee on the right. Stacked on narrow screens.
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex flex-col gap-6">
        <TicketHeader ticket={ticket} />

        <TicketMessage ticket={ticket} />

        {/* Keyed so another ticket's page starts without a summary. */}
        <TicketSummary key={ticket.id} />

        <TicketReplies ticket={ticket} />
      </div>

      <UpdateTicket ticket={ticket} />
    </div>
  )
}
