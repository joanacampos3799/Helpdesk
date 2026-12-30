import type { TicketListItem } from '@helpdesk/shared'
import { dateTimeFormat } from '@/helpers/format'

/**
 * The top of a ticket's page: its subject (the page's `h1`), who sent it
 * (name and email), and when it was created and last updated.
 */
export function TicketHeader({
  ticket,
}: {
  ticket: Pick<
    TicketListItem,
    'subject' | 'senderName' | 'senderEmail' | 'createdAt' | 'updatedAt'
  >
}) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">{ticket.subject}</h1>
      <p className="text-sm text-muted-foreground">
        From <span className="text-foreground">{ticket.senderName}</span> (
        {ticket.senderEmail})
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <p>
          Created <DateTime iso={ticket.createdAt} />
        </p>
        <p>
          Updated <DateTime iso={ticket.updatedAt} />
        </p>
      </div>
    </div>
  )
}

/** An ISO 8601 timestamp, formatted in the user's locale. */
function DateTime({ iso }: { iso: string }) {
  return <time dateTime={iso}>{dateTimeFormat.format(new Date(iso))}</time>
}
