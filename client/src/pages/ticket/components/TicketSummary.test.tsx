import { describe, expect, test } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunctionArgs } from 'react-router'
import { renderWithQuery } from '@/test/render'
import type { SummaryActionData } from '@/pages/ticket/ticket'
import { TicketSummary } from './TicketSummary'

/**
 * A stand-in for ticketAction that records each submission and answers with
 * the next of `results` (the last one again once they run out). Assert on
 * `sent` in the test: an `expect` inside an action would fail in the router.
 */
function summaryAction(...results: SummaryActionData[]) {
  const sent: { method: string; fields: Record<string, unknown> }[] = []
  const action = async ({ request }: ActionFunctionArgs) => {
    sent.push({
      method: request.method.toUpperCase(),
      fields: Object.fromEntries(await request.formData()),
    })
    return results[Math.min(sent.length, results.length) - 1]!
  }
  return { action, sent }
}

/** The component on the ticket route; `action` stands in for ticketAction. */
function renderSummary(
  action: (args: ActionFunctionArgs) => Promise<SummaryActionData>,
) {
  renderWithQuery(TicketSummary, {
    path: '/tickets/:ticketId',
    url: '/tickets/41',
    action,
  })
}

function summarizeButton() {
  return screen.getByRole('button', { name: /Summarize|Summarizing…/ })
}

describe('TicketSummary', () => {
  test('starts with an enabled "Summarize" button and no summary', () => {
    renderSummary(summaryAction({ ok: true, summary: 'x' }).action)
    expect(summarizeButton()).toHaveTextContent('Summarize')
    expect(summarizeButton()).toBeEnabled()
    expect(
      screen.queryByRole('region', { name: 'Summary' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('posts intent=summarize to the route action and shows the summary', async () => {
    const user = userEvent.setup()
    const { action, sent } = summaryAction({
      ok: true,
      summary: 'Lena cannot upload.\n- Waiting for the student.',
    })
    renderSummary(action)

    await user.click(summarizeButton())

    const region = await screen.findByRole('region', { name: 'Summary' })
    expect(region).toHaveTextContent('Lena cannot upload.')
    expect(region).toHaveTextContent('- Waiting for the student.')
    expect(sent).toEqual([{ method: 'POST', fields: { intent: 'summarize' } }])
  })

  test('makes a new summary on every click, replacing the last one', async () => {
    const user = userEvent.setup()
    const { action, sent } = summaryAction(
      { ok: true, summary: 'First summary' },
      { ok: true, summary: 'Second summary' },
    )
    renderSummary(action)

    await user.click(summarizeButton())
    await screen.findByText('First summary')
    await user.click(summarizeButton())

    await screen.findByText('Second summary')
    expect(screen.queryByText('First summary')).not.toBeInTheDocument()
    expect(sent).toHaveLength(2)
  })

  test('shows "Summarizing…" and disables the button while waiting', async () => {
    const user = userEvent.setup()
    let finish: (result: SummaryActionData) => void = () => {}
    renderSummary(
      () =>
        new Promise<SummaryActionData>((resolve) => {
          finish = resolve
        }),
    )

    await user.click(summarizeButton())

    await waitFor(() =>
      expect(summarizeButton()).toHaveTextContent('Summarizing…'),
    )
    expect(summarizeButton()).toBeDisabled()

    finish({ ok: true, summary: 'Done' })
    await screen.findByText('Done')
    expect(summarizeButton()).toHaveTextContent('Summarize')
    expect(summarizeButton()).toBeEnabled()
  })

  test('shows the error when the summary fails, and can try again', async () => {
    const user = userEvent.setup()
    const { action } = summaryAction(
      { ok: false, error: 'Summaries are not available right now.' },
      { ok: true, summary: 'Now it works' },
    )
    renderSummary(action)

    await user.click(summarizeButton())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not summarize the ticket')
    expect(alert).toHaveTextContent('Summaries are not available right now.')
    expect(
      screen.queryByRole('region', { name: 'Summary' }),
    ).not.toBeInTheDocument()

    await user.click(summarizeButton())
    await screen.findByText('Now it works')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
