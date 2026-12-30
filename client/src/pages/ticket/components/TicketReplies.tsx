import { useState } from 'react'
import { BotIcon, HeadsetIcon } from 'lucide-react'
import { SenderType } from '@helpdesk/shared'
import type { TicketDetail, TicketReply } from '@helpdesk/shared'
import { dateTimeFormat, initials } from '@/helpers/format'
import { cn } from '@/helpers/utils'
import { EmailBody, EmailViewToggle } from '@/pages/ticket/components/EmailBody'
import type { EmailView } from '@/pages/ticket/components/EmailBody'
import { ReplyForm } from '@/pages/ticket/components/ReplyForm'

/**
 * The ticket's conversation, oldest first, as chat bubbles, and the form to
 * add a reply. The student's replies (named after the ticket's sender) are
 * grey, on the left, with their initials; staff replies are on the right: an
 * agent's in the primary colour with a headset, the AI's (when it resolved the
 * ticket from the knowledge base) lilac with a bot. A student's reply that
 * came with an HTML version can be switched to "Formatted", like the message.
 */
export function TicketReplies({ ticket }: { ticket: TicketDetail }) {
  const { replies } = ticket
  return (
    <section aria-labelledby="ticket-replies" className="flex flex-col gap-5">
      <h2 id="ticket-replies" className="text-2xl font-bold tracking-tight">
        Conversation
      </h2>
      {replies.length === 0 ? (
        <p className="text-sm text-muted-foreground">No replies yet.</p>
      ) : (
        <ol className="flex flex-col gap-5">
          {replies.map((reply) => (
            <li key={reply.id}>
              <Reply reply={reply} ticket={ticket} />
            </li>
          ))}
        </ol>
      )}
      <div className="rounded-2xl border p-4">
        <ReplyForm />
      </div>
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
      className={cn('flex items-start gap-3', !student && 'flex-row-reverse')}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold',
          student
            ? 'bg-accent text-brand'
            : ai
              ? 'bg-ai text-ai-foreground'
              : 'bg-primary text-primary-foreground',
        )}
      >
        {student ? (
          initials(ticket.senderName)
        ) : ai ? (
          <BotIcon className="size-5" />
        ) : (
          <HeadsetIcon className="size-5" />
        )}
      </span>
      <div
        className={cn(
          'flex max-w-[85%] min-w-0 flex-col gap-2 px-5 py-4',
          student
            ? 'rounded-[4px_20px_20px_20px] bg-muted'
            : 'rounded-[20px_4px_20px_20px]',
          ai && 'bg-ai text-ai-foreground',
          !student && !ai && 'bg-primary text-primary-foreground',
        )}
      >
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {student && (
            <span className="font-semibold">{ticket.senderName}</span>
          )}
          <span className={cn(!student && 'font-semibold')}>
            {student ? 'Student' : ai ? 'AI' : 'Agent'}
          </span>
          <time
            dateTime={reply.createdAt}
            className={student ? 'text-muted-foreground' : 'text-foreground/75'}
          >
            {dateTimeFormat.format(new Date(reply.createdAt))}
          </time>
          {reply.bodyHtml !== null && (
            <span className="ml-auto">
              <EmailViewToggle
                label="Reply view"
                view={view}
                onChange={setView}
              />
            </span>
          )}
        </header>
        <EmailBody body={reply.body} bodyHtml={reply.bodyHtml} view={view} />
      </div>
    </article>
  )
}
