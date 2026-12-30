import { SparklesIcon } from 'lucide-react'
import { useFetcher } from 'react-router'
import { SUMMARIZE_INTENT } from '@/pages/ticket/ticket'
import type { SummaryActionData } from '@/pages/ticket/ticket'
import { Button } from '@/ui/button'
import { Card, CardContent, CardHeader } from '@/ui/card'
import { ErrorAlert } from '@/ui/ErrorAlert'
import { Spinner } from '@/ui/spinner'

/**
 * The "Summarize" button under the ticket's message, and the AI summary of
 * the ticket and its replies once there is one. Every click posts
 * `intent=summarize` to the page's action (`ticketAction`), which asks the
 * API for a new summary: nothing is cached or saved, so it always covers the
 * latest replies. The previous summary stays visible while a new one is made.
 *
 * Render it with `key={ticket.id}`, so another ticket starts without one.
 */
export function TicketSummary() {
  const fetcher = useFetcher<SummaryActionData>()
  const summarizing = fetcher.state !== 'idle'
  const summary = fetcher.data?.ok ? fetcher.data.summary : null
  const error = fetcher.data?.ok === false ? fetcher.data.error : null

  function onSummarize() {
    return fetcher.submit({ intent: SUMMARIZE_INTENT }, { method: 'post' })
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button
          type="button"
          variant="ai"
          disabled={summarizing}
          onClick={onSummarize}
        >
          {summarizing ? <Spinner /> : <SparklesIcon />}
          {summarizing ? 'Summarizing…' : 'Summarize'}
        </Button>
      </div>
      <ErrorAlert title="Could not summarize the ticket" error={error} />
      {summary !== null && (
        <section aria-labelledby="ticket-summary" aria-busy={summarizing}>
          <Card className="bg-ai-soft">
            <CardHeader>
              <h2
                id="ticket-summary"
                className="flex items-center gap-2 text-lg font-semibold"
              >
                <SparklesIcon aria-hidden className="size-4" />
                Summary
              </h2>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{summary}</p>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  )
}
