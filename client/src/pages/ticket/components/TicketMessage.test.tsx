// jsdom, not happy-dom: the formatted view runs DOMPurify, which doesn't work
// correctly under happy-dom (see ui/SafeHtml.test.tsx).
// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TicketCategory, TicketStatus } from '@helpdesk/shared'
import type { TicketDetail } from '@helpdesk/shared'
import { TicketMessage } from './TicketMessage'

const ticket: TicketDetail = {
  id: 41,
  subject: 'Cannot submit my assignment on Moodle',
  status: TicketStatus.Open,
  category: TicketCategory.GeneralQuestion,
  senderEmail: 'lena.fischer@uni.example',
  senderName: 'Lena Fischer',
  assignedTo: null,
  body: 'Hello,\n\nThe upload fails.\n\nThanks,\nLena',
  bodyHtml: '<p>Hello,</p><p>The upload <strong>fails</strong>.</p>',
  replies: [],
  createdAt: '2026-12-20T13:13:13.000Z',
  updatedAt: '2026-12-20T13:13:13.000Z',
}

function message() {
  return screen.getByRole('region', { name: 'Message' })
}

function viewButton(name: 'Plain text' | 'Formatted') {
  return within(message()).getByRole('button', { name })
}

describe('TicketMessage', () => {
  test('starts with the plain-text body', () => {
    render(<TicketMessage ticket={ticket} />)
    expect(viewButton('Plain text')).toHaveAttribute('aria-pressed', 'true')
    expect(viewButton('Formatted')).toHaveAttribute('aria-pressed', 'false')
    expect(within(message()).getByText(/Thanks/).textContent).toBe(ticket.body)
    expect(message().querySelector('strong')).toBeNull()
  })

  test('switches to the formatted email and back', async () => {
    const user = userEvent.setup()
    render(<TicketMessage ticket={ticket} />)

    await user.click(viewButton('Formatted'))
    expect(viewButton('Formatted')).toHaveAttribute('aria-pressed', 'true')
    expect(within(message()).getByText('fails').tagName).toBe('STRONG')
    expect(within(message()).getByText('Hello,').tagName).toBe('P')
    expect(message()).not.toHaveTextContent('Thanks')

    await user.click(viewButton('Plain text'))
    expect(within(message()).getByText(/Thanks/).textContent).toBe(ticket.body)
  })

  test('formats the email without its scripts, images or handlers', async () => {
    const user = userEvent.setup()
    render(
      <TicketMessage
        ticket={{
          ...ticket,
          bodyHtml:
            '<p onclick="alert(1)">Hello</p><script>alert(1)</script>' +
            '<img src="x" onerror="alert(1)"><a href="javascript:alert(1)">x</a>',
        }}
      />,
    )
    await user.click(viewButton('Formatted'))

    expect(within(message()).getByText('Hello')).not.toHaveAttribute('onclick')
    expect(message().querySelector('script, img, [onerror]')).toBeNull()
    expect(within(message()).getByText('x')).not.toHaveAttribute('href')
  })

  test('offers no formatted view when the email had no HTML', () => {
    render(<TicketMessage ticket={{ ...ticket, bodyHtml: null }} />)
    expect(
      within(message()).queryByRole('button', { name: 'Formatted' }),
    ).not.toBeInTheDocument()
    expect(within(message()).getByText(/Thanks/)).toBeInTheDocument()
  })
})
