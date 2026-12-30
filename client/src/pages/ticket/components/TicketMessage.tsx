import { useState } from 'react'
import type { TicketDetail } from '@helpdesk/shared'
import { EmailBody, EmailViewToggle } from '@/pages/ticket/components/EmailBody'
import type { EmailView } from '@/pages/ticket/components/EmailBody'
import { Card, CardContent, CardHeader } from '@/ui/card'

/**
 * The email the ticket came from. Plain text by default; when the email also
 * had an HTML version, "Formatted" shows it, cleaned by SafeHtml.
 */
export function TicketMessage({ ticket }: { ticket: TicketDetail }) {
  const [view, setView] = useState<EmailView>('text')
  const { body, bodyHtml } = ticket

  return (
    <section aria-labelledby="ticket-body">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <h2 id="ticket-body" className="text-lg font-semibold">
            Message
          </h2>
          {bodyHtml !== null && (
            <EmailViewToggle
              label="Message view"
              view={view}
              onChange={setView}
            />
          )}
        </CardHeader>
        <CardContent>
          <EmailBody body={body} bodyHtml={bodyHtml} view={view} />
        </CardContent>
      </Card>
    </section>
  )
}
