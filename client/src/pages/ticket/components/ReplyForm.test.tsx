import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunctionArgs } from 'react-router'
import { REPLY_MAX_LENGTH } from '@helpdesk/shared'
import { renderWithQuery } from '@/test/render'
import type { TicketActionData } from '@/pages/ticket/ticket'
import { ReplyForm } from './ReplyForm'

/**
 * The form on the ticket route, as on the page. `action` stands in for
 * ticketAction; by default it records each submission and succeeds.
 */
function renderReplyForm(
  action: (
    args: ActionFunctionArgs,
  ) => Promise<TicketActionData> = async () => ({
    ok: true,
  }),
) {
  const spy = vi.fn(action)
  renderWithQuery(ReplyForm, {
    path: '/tickets/:ticketId',
    url: '/tickets/41',
    action: spy,
  })
  return spy
}

/**
 * A stand-in for ticketAction that records each submission (method and
 * fields) and answers with `result`. Assert on `sent` in the test: an
 * `expect` inside an action would fail in the router, not in the test.
 */
function recordingAction(result: TicketActionData = { ok: true }) {
  const sent: { method: string; fields: Record<string, unknown> }[] = []
  const action = async ({
    request,
  }: ActionFunctionArgs): Promise<TicketActionData> => {
    sent.push({
      method: request.method.toUpperCase(),
      fields: Object.fromEntries(await request.formData()),
    })
    return result
  }
  return { action, sent }
}

function replyBox() {
  return screen.getByRole('textbox', { name: 'Your reply' })
}

function sendButton() {
  return screen.getByRole('button', { name: /Send reply|Sending…/ })
}

describe('ReplyForm', () => {
  test('starts with an empty, labelled reply box and a "Send reply" button', () => {
    renderReplyForm()
    expect(replyBox()).toHaveValue('')
    expect(replyBox()).not.toHaveAttribute('aria-invalid', 'true')
    expect(sendButton()).toHaveTextContent('Send reply')
    expect(sendButton()).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('posts the reply to the route action, trimmed, with only the body', async () => {
    const user = userEvent.setup()
    const { action, sent } = recordingAction()
    renderReplyForm(action)

    await user.type(replyBox(), '  Hi Lena,{Enter}{Enter}Try again now.  ')
    await user.click(sendButton())

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({
      method: 'POST',
      fields: { body: 'Hi Lena,\n\nTry again now.' },
    })
  })

  test('empties the box once the reply is saved', async () => {
    const user = userEvent.setup()
    renderReplyForm()

    await user.type(replyBox(), 'Thanks, fixed now.')
    await user.click(sendButton())

    await waitFor(() => expect(replyBox()).toHaveValue(''))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('shows "Sending…" and disables the button while the reply is saving', async () => {
    const user = userEvent.setup()
    let finish: (result: TicketActionData) => void = () => {}
    renderReplyForm(
      () =>
        new Promise<TicketActionData>((resolve) => {
          finish = resolve
        }),
    )

    await user.type(replyBox(), 'Hello')
    await user.click(sendButton())

    await waitFor(() => expect(sendButton()).toHaveTextContent('Sending…'))
    expect(sendButton()).toBeDisabled()
    // The text stays until the reply is saved.
    expect(replyBox()).toHaveValue('Hello')

    finish({ ok: true })
    // The box empties in an effect after the render that ends "Sending…", so
    // wait for that last.
    await waitFor(() => expect(replyBox()).toHaveValue(''))
    expect(sendButton()).toHaveTextContent('Send reply')
    expect(sendButton()).toBeEnabled()
  })

  test('refuses an empty reply without sending it', async () => {
    const user = userEvent.setup()
    const action = renderReplyForm()

    await user.click(sendButton())

    expect(await screen.findByText('Write a reply.')).toBeInTheDocument()
    expect(replyBox()).toHaveAttribute('aria-invalid', 'true')
    expect(action).not.toHaveBeenCalled()
  })

  test('refuses a reply of only whitespace without sending it', async () => {
    const user = userEvent.setup()
    const action = renderReplyForm()

    await user.type(replyBox(), '   {Enter}  ')
    await user.click(sendButton())

    expect(await screen.findByText('Write a reply.')).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('refuses a reply over the maximum length without sending it', async () => {
    const user = userEvent.setup()
    const action = renderReplyForm()

    await user.click(replyBox())
    await user.paste('x'.repeat(REPLY_MAX_LENGTH + 1))
    await user.click(sendButton())

    expect(
      await screen.findByText(
        `Reply must be at most ${REPLY_MAX_LENGTH} characters.`,
      ),
    ).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('sends a reply of exactly the maximum length', async () => {
    const user = userEvent.setup()
    const { action, sent } = recordingAction()
    renderReplyForm(action)

    await user.click(replyBox())
    await user.paste('x'.repeat(REPLY_MAX_LENGTH))
    await user.click(sendButton())

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]?.fields.body).toHaveLength(REPLY_MAX_LENGTH)
  })

  test('clears the validation message once the reply is valid', async () => {
    const user = userEvent.setup()
    renderReplyForm()

    await user.click(sendButton())
    expect(await screen.findByText('Write a reply.')).toBeInTheDocument()

    await user.type(replyBox(), 'Hello')
    await waitFor(() =>
      expect(screen.queryByText('Write a reply.')).not.toBeInTheDocument(),
    )
    expect(replyBox()).not.toHaveAttribute('aria-invalid', 'true')
  })

  test("shows the action's error and keeps the text when the reply is refused", async () => {
    const user = userEvent.setup()
    renderReplyForm(async () => ({ ok: false, error: 'Ticket not found.' }))

    await user.type(replyBox(), 'Hello')
    await user.click(sendButton())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not send the reply')
    expect(alert).toHaveTextContent('Ticket not found.')
    expect(replyBox()).toHaveValue('Hello')
    expect(sendButton()).toBeEnabled()
  })

  test('a successful retry after a refusal hides the error and empties the box', async () => {
    const user = userEvent.setup()
    const results: TicketActionData[] = [
      { ok: false, error: 'Ticket not found.' },
      { ok: true },
    ]
    const action = renderReplyForm(async () => results.shift()!)

    await user.type(replyBox(), 'Hello')
    await user.click(sendButton())
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(sendButton())
    await waitFor(() => expect(replyBox()).toHaveValue(''))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(action).toHaveBeenCalledTimes(2)
  })
})
