import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunctionArgs } from 'react-router'
import { REPLY_MAX_LENGTH } from '@helpdesk/shared'
import { renderWithQuery } from '@/test/render'
import type { PolishActionData, TicketActionData } from '@/pages/ticket/ticket'
import { ReplyForm } from './ReplyForm'

/**
 * The form on the ticket route, as on the page. `action` stands in for
 * ticketAction; by default it records each submission and succeeds.
 */
function renderReplyForm(
  action: (
    args: ActionFunctionArgs,
  ) => Promise<TicketActionData | PolishActionData> = async () => ({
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
function recordingAction(
  result: TicketActionData | PolishActionData = { ok: true },
) {
  const sent: { method: string; fields: Record<string, unknown> }[] = []
  const action = async ({
    request,
  }: ActionFunctionArgs): Promise<TicketActionData | PolishActionData> => {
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

function polishButton() {
  return screen.getByRole('button', { name: /Polish/ })
}

function sendButton() {
  return screen.getByRole('button', { name: /Send reply|Sending…/ })
}

describe('ReplyForm', () => {
  test('starts with an empty, labelled reply box and a disabled "Send reply" button', () => {
    renderReplyForm()
    expect(replyBox()).toHaveValue('')
    expect(replyBox()).not.toHaveAttribute('aria-invalid', 'true')
    expect(sendButton()).toHaveTextContent('Send reply')
    expect(sendButton()).toBeDisabled()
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
        new Promise<TicketActionData | PolishActionData>((resolve) => {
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
    // Disabled again: the box is empty.
    expect(sendButton()).toBeDisabled()
  })

  test('enables "Send reply" once there is text, and disables it again when the box is emptied', async () => {
    const user = userEvent.setup()
    renderReplyForm()

    await user.type(replyBox(), 'Hi')
    expect(sendButton()).toBeEnabled()

    await user.clear(replyBox())
    expect(sendButton()).toBeDisabled()
    expect(screen.queryByText('Write a reply.')).not.toBeInTheDocument()
  })

  test('keeps "Send reply" disabled for a reply of only whitespace, without a message', async () => {
    const user = userEvent.setup()
    const action = renderReplyForm()

    await user.type(replyBox(), '   {Enter}  ')
    expect(sendButton()).toBeDisabled()

    await user.click(sendButton())
    expect(screen.queryByText('Write a reply.')).not.toBeInTheDocument()
    expect(replyBox()).not.toHaveAttribute('aria-invalid', 'true')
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
    const tooLong = `Reply must be at most ${REPLY_MAX_LENGTH} characters.`
    renderReplyForm()

    await user.click(replyBox())
    await user.paste('x'.repeat(REPLY_MAX_LENGTH + 1))
    await user.click(sendButton())
    expect(await screen.findByText(tooLong)).toBeInTheDocument()

    await user.clear(replyBox())
    await user.type(replyBox(), 'Hello')
    await waitFor(() =>
      expect(screen.queryByText(tooLong)).not.toBeInTheDocument(),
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

  test('has a "Polish" button before "Send reply"', () => {
    renderReplyForm()
    const buttons = screen.getAllByRole('button')
    expect(buttons.indexOf(polishButton())).toBeLessThan(
      buttons.indexOf(sendButton()),
    )
    expect(polishButton()).toHaveTextContent('Polish')
  })

  test('"Polish" posts the trimmed draft with intent=polish and puts the polished text in the box', async () => {
    const user = userEvent.setup()
    const { action, sent } = recordingAction({
      ok: true,
      body: 'Hi Lena,\n\nI have reset your password.',
    })
    renderReplyForm(action)

    await user.type(replyBox(), '  i reset ur password  ')
    await user.click(polishButton())

    await waitFor(() =>
      expect(replyBox()).toHaveValue('Hi Lena,\n\nI have reset your password.'),
    )
    expect(sent).toEqual([
      {
        method: 'POST',
        fields: { intent: 'polish', body: 'i reset ur password' },
      },
    ])
  })

  test('the polished reply is sent with "Send reply"', async () => {
    const user = userEvent.setup()
    const results: (TicketActionData | PolishActionData)[] = [
      { ok: true, body: 'Polished text.' },
      { ok: true },
    ]
    const { action, sent } = recordingAction()
    renderReplyForm(async (args) => {
      await action(args)
      return results.shift()!
    })

    await user.type(replyBox(), 'draft')
    await user.click(polishButton())
    await waitFor(() => expect(replyBox()).toHaveValue('Polished text.'))
    await user.click(sendButton())

    await waitFor(() => expect(replyBox()).toHaveValue(''))
    expect(sent[1]).toEqual({
      method: 'POST',
      fields: { body: 'Polished text.' },
    })
  })

  test('"Polish" is disabled, without a message, while the box is empty or only whitespace', async () => {
    const user = userEvent.setup()
    const action = renderReplyForm()
    expect(polishButton()).toBeDisabled()

    await user.type(replyBox(), '   {Enter}  ')
    expect(polishButton()).toBeDisabled()
    await user.click(polishButton())
    expect(screen.queryByText('Write a reply.')).not.toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()

    await user.type(replyBox(), 'Hi')
    expect(polishButton()).toBeEnabled()
    await user.clear(replyBox())
    expect(polishButton()).toBeDisabled()
  })

  test('shows "Polishing…", disables both buttons and locks the box while polishing', async () => {
    const user = userEvent.setup()
    let finish: (result: PolishActionData) => void = () => {}
    renderReplyForm(
      () =>
        new Promise<PolishActionData>((resolve) => {
          finish = resolve
        }),
    )

    await user.type(replyBox(), 'draft')
    await user.click(polishButton())

    await waitFor(() => expect(polishButton()).toHaveTextContent('Polishing…'))
    expect(polishButton()).toBeDisabled()
    expect(sendButton()).toBeDisabled()
    expect(replyBox()).toHaveAttribute('readonly')

    finish({ ok: true, body: 'Better draft.' })
    await waitFor(() => expect(replyBox()).toHaveValue('Better draft.'))
    expect(polishButton()).toHaveTextContent('Polish')
    expect(polishButton()).toBeEnabled()
    expect(sendButton()).toBeEnabled()
    expect(replyBox()).not.toHaveAttribute('readonly')
  })

  test('shows the error and keeps the draft when polishing fails', async () => {
    const user = userEvent.setup()
    renderReplyForm(async () => ({
      ok: false,
      error: 'Polishing is not available right now.',
    }))

    await user.type(replyBox(), 'my draft')
    await user.click(polishButton())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not polish the reply')
    expect(alert).toHaveTextContent('Polishing is not available right now.')
    expect(replyBox()).toHaveValue('my draft')
  })

  test('a successful polish after a failed one hides the error', async () => {
    const user = userEvent.setup()
    const results: PolishActionData[] = [
      { ok: false, error: 'Could not polish the reply. Try again.' },
      { ok: true, body: 'Better draft.' },
    ]
    renderReplyForm(async () => results.shift()!)

    await user.type(replyBox(), 'draft')
    await user.click(polishButton())
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(polishButton())
    await waitFor(() => expect(replyBox()).toHaveValue('Better draft.'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('the polished text can be edited before it is sent', async () => {
    const user = userEvent.setup()
    const results: (TicketActionData | PolishActionData)[] = [
      { ok: true, body: 'Polished text.' },
      { ok: true },
    ]
    const { action, sent } = recordingAction()
    renderReplyForm(async (args) => {
      await action(args)
      return results.shift()!
    })

    await user.type(replyBox(), 'draft')
    await user.click(polishButton())
    await waitFor(() => expect(replyBox()).toHaveValue('Polished text.'))
    await user.type(replyBox(), ' Thanks!')
    await user.click(sendButton())

    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]?.fields).toEqual({ body: 'Polished text. Thanks!' })
  })

  test('polishing again sends the current text and shows the newest result', async () => {
    const user = userEvent.setup()
    const results: PolishActionData[] = [
      { ok: true, body: 'First polish.' },
      { ok: true, body: 'Second polish.' },
    ]
    const { action, sent } = recordingAction()
    renderReplyForm(async (args) => {
      await action(args)
      return results.shift()!
    })

    await user.type(replyBox(), 'draft')
    await user.click(polishButton())
    await waitFor(() => expect(replyBox()).toHaveValue('First polish.'))
    await user.click(polishButton())

    await waitFor(() => expect(replyBox()).toHaveValue('Second polish.'))
    expect(sent.map(({ fields }) => fields.body)).toEqual([
      'draft',
      'First polish.',
    ])
  })
})
