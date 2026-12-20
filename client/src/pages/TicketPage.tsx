import { Link, useParams } from 'react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { ArrowLeftIcon } from 'lucide-react'
import { TicketControls } from '@/components/tickets/TicketControls'
import { TicketStatusBadge } from '@/components/tickets/TicketStatusBadge'
import { dateTimeFormat } from '@/components/tickets/format'
import { Separator } from '@/components/ui/separator'
import { ticketQuery } from '@/routes/tickets'

/** One ticket: header, status/category/assignee controls and its body. */
export function TicketPage() {
  const { ticketId = '' } = useParams()
  // Already in the cache: ticketLoader fetched it before this page rendered.
  const {
    data: { ticket },
  } = useSuspenseQuery(ticketQuery(ticketId))

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/tickets"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        All tickets
      </Link>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">
            <span className="text-muted-foreground">#{ticket.id}</span>{' '}
            {ticket.subject}
          </h1>
          <TicketStatusBadge status={ticket.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          From <span className="text-foreground">{ticket.senderName}</span> (
          {ticket.senderEmail}) · Created{' '}
          <time dateTime={ticket.createdAt}>
            {dateTimeFormat.format(new Date(ticket.createdAt))}
          </time>
        </p>
      </div>

      <TicketControls ticket={ticket} />

      <Separator />

      <section className="flex flex-col gap-4" aria-labelledby="ticket-body">
        <h2 id="ticket-body" className="text-lg font-semibold">
          Message
        </h2>
        {/* The plain-text body only: bodyHtml is untrusted email HTML and is
            never rendered as HTML. */}
        <p className="text-sm whitespace-pre-wrap">{ticket.body}</p>
      </section>
    </div>
  )
}
