import { useState } from 'react'
import { SenderType } from '@helpdesk/shared'
import type { TicketDetail, TicketReply } from '@helpdesk/shared'
import { dateTimeFormat } from '@/helpers/format'
import { cn } from '@/helpers/utils'
import { EmailBody, EmailViewToggle } from '@/pages/ticket/components/EmailBody'
import type { EmailView } from '@/pages/ticket/components/EmailBody'
import { ReplyForm } from '@/pages/ticket/components/ReplyForm'
import { Badge } from '@/ui/badge'
import { Card, CardContent, CardHeader } from '@/ui/card'
import { Separator } from '@/ui/separator'

/**
 * The ticket's reply thread, oldest first, and the form to add a reply. Each
 * reply says whose it is: the student's (named after the ticket's sender), an
 * agent's, or the AI's (when it resolved the ticket from the knowledge base);
 * the student's have a different background. A student's reply that
 * came with an HTML version can be switched to "Formatted", like the message.
 */
export function TicketReplies({ ticket }: { ticket: TicketDetail }) {
  const { replies } = ticket
  return (
    <section aria-labelledby="ticket-replies">
      <Card>
        <CardHeader>
          <h2 id="ticket-replies" className="text-lg font-semibold">
            Replies
          </h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {replies.length === 0 ? (
            <p className="text-sm text-muted-foreground">No replies yet.</p>
          ) : (
            <ol className="flex flex-col gap-4">
              {replies.map((reply) => (
                <li key={reply.id}>
                  <Reply reply={reply} ticket={ticket} />
                </li>
              ))}
            </ol>
          )}
          <Separator />
          <ReplyForm />
        </CardContent>
      </Card>
    </section>
  )
}

function Reply({
  reply,
  ticket,
}: {
  reply: TicketReply
  ticket: TicketDetail
}) {
  const [view, setView] = useState<EmailView>('text')
  const student = reply.senderType === SenderType.Student
  const ai = reply.senderType === SenderType.Ai
  return (
    <article
      aria-label={
        student
          ? `Reply from ${ticket.senderName}`
          : ai
            ? 'AI reply'
            : 'Agent reply'
      }
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-4',
        student ? 'bg-muted' : 'bg-card',
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <span className="flex items-center gap-2">
          {student && <span className="font-medium">{ticket.senderName}</span>}
          <Badge variant={student ? 'outline' : 'secondary'}>
            {student ? 'Student' : ai ? 'AI' : 'Agent'}
          </Badge>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <time dateTime={reply.createdAt} className="text-muted-foreground">
            {dateTimeFormat.format(new Date(reply.createdAt))}
          </time>
          {reply.bodyHtml !== null && (
            <EmailViewToggle
              label="Reply view"
              view={view}
              onChange={setView}
            />
          )}
        </span>
      </header>
      <EmailBody body={reply.body} bodyHtml={reply.bodyHtml} view={view} />
    </article>
  )
}
