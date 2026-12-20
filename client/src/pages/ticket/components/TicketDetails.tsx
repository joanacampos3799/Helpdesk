import { useParams } from 'react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { dateTimeFormat } from '@/helpers/format'
import { TicketAssignee } from '@/pages/ticket/components/TicketAssignee'
import { TicketCategoryBadge } from '@/pages/ticket/components/TicketCategoryBadge'
import { ticketQuery } from '@/pages/ticket/queries/ticket'
import { Card, CardContent, CardHeader } from '@/ui/card'
import { TicketStatusBadge } from '@/ui/TicketStatusBadge'

/**
 * The ticket the URL names: title, status and category badges, sender and
 * assignee, dates, and its message.
 */
export function TicketDetails() {
  const { ticketId = '' } = useParams()
  // Already in the cache: ticketLoader fetched it before this rendered.
  const {
    data: { ticket },
  } = useSuspenseQuery(ticketQuery(ticketId))

  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold">{ticket.subject}</h1>
        <div className="flex flex-wrap gap-2">
          <TicketStatusBadge status={ticket.status} />
          <TicketCategoryBadge category={ticket.category} />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* leading-8: same height as the assignee row, so they line up. */}
          <p className="text-sm leading-8 text-muted-foreground">
            From <span className="text-foreground">{ticket.senderName}</span> (
            {ticket.senderEmail})
          </p>
          <TicketAssignee ticket={ticket} />
        </div>
        <div className="flex flex-wrap justify-between gap-4 text-sm text-muted-foreground">
          <p>
            Created{' '}
            <time dateTime={ticket.createdAt}>
              {dateTimeFormat.format(new Date(ticket.createdAt))}
            </time>
          </p>
          <p>
            Updated{' '}
            <time dateTime={ticket.updatedAt}>
              {dateTimeFormat.format(new Date(ticket.updatedAt))}
            </time>
          </p>
        </div>
      </div>

      <section aria-labelledby="ticket-body">
        <Card>
          <CardHeader>
            <h2 id="ticket-body" className="text-lg font-semibold">
              Message
            </h2>
          </CardHeader>
          <CardContent>
            {/* The plain-text body only: bodyHtml is untrusted email HTML and
                is never rendered as HTML. */}
            <p className="text-sm whitespace-pre-wrap">{ticket.body}</p>
          </CardContent>
        </Card>
      </section>
    </>
  )
}
