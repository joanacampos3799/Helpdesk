import { TicketCount } from '@/pages/tickets/components/TicketCount'
import { TicketList } from '@/pages/tickets/components/TicketList'

/** Ticket list for agents and the admin. */
export function TicketsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Tickets</h1>
        <TicketCount />
      </div>
      <TicketList />
    </div>
  )
}
