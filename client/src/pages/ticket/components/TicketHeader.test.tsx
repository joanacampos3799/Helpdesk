import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TicketHeader } from './TicketHeader'

const ticket = {
  subject: 'Cannot submit my assignment on Moodle',
  senderName: 'Lena Fischer',
  senderEmail: 'lena.fischer@uni.example',
  createdAt: '2026-12-20T13:13:13.000Z',
  updatedAt: '2026-12-21T08:30:00.000Z',
}

/** The component formats dates in the runner's locale; expect the same. */
function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso))
}

describe('TicketHeader', () => {
  test('shows the subject as the page heading', () => {
    render(<TicketHeader ticket={ticket} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /^Cannot submit my assignment on Moodle$/,
    )
  })

  test('shows the sender name and email', () => {
    render(<TicketHeader ticket={ticket} />)
    expect(screen.getByText(/^From/)).toHaveTextContent(
      'From Lena Fischer (lena.fischer@uni.example)',
    )
  })

  test('shows when it was created and updated, as machine-readable times', () => {
    render(<TicketHeader ticket={ticket} />)

    const created = screen.getByText(/^Created/)
    expect(created).toHaveTextContent(
      `Created ${formatDateTime(ticket.createdAt)}`,
    )
    expect(created.querySelector('time')).toHaveAttribute(
      'datetime',
      ticket.createdAt,
    )

    const updated = screen.getByText(/^Updated/)
    expect(updated).toHaveTextContent(
      `Updated ${formatDateTime(ticket.updatedAt)}`,
    )
    expect(updated.querySelector('time')).toHaveAttribute(
      'datetime',
      ticket.updatedAt,
    )
  })

  test('shows a sender name containing HTML as text', () => {
    render(
      <TicketHeader ticket={{ ...ticket, senderName: '<u>Mallory</u>' }} />,
    )
    expect(screen.getByText(/^From/)).toHaveTextContent('From <u>Mallory</u>')
    expect(document.querySelector('u')).toBeNull()
  })
})
