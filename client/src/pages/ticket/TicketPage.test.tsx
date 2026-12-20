import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunctionArgs } from 'react-router'
import { Role, TicketCategory, TicketStatus } from '@helpdesk/shared'
import type { TicketDetail, UserListItem } from '@helpdesk/shared'
import { usersQuery } from '@/pages/users/queries/users'
import { renderWithQuery, testAdmin } from '@/test/render'
import type { TestUser } from '@/test/render'
import type { TicketActionData } from './ticket'
import { ticketQuery } from './queries/ticket'
import { TicketPage } from './TicketPage'

/** A ticket as the webhook creates it: open, unassigned, General Question. */
const ticket: TicketDetail = {
  id: 41,
  subject: 'Cannot submit my assignment on Moodle',
  status: TicketStatus.Open,
  category: TicketCategory.GeneralQuestion,
  senderEmail: 'lena.fischer@uni.example',
  senderName: 'Lena Fischer',
  assignedTo: null,
  body: 'Hello,\n\nThe upload fails.\n\nThanks,\nLena',
  bodyHtml: '<p>Hello,</p><p>The upload fails.</p>',
  createdAt: '2026-12-20T13:13:13.000Z',
  updatedAt: '2026-12-20T13:13:13.000Z',
}

const agent: TestUser = {
  id: 'user-bo',
  name: 'Bo Agent',
  email: 'bo@example.com',
  role: Role.Agent,
}

const staff: UserListItem[] = [
  {
    id: testAdmin.id,
    name: testAdmin.name,
    email: testAdmin.email,
    role: Role.Admin,
    createdAt: '2026-10-01T09:00:00.000Z',
  },
  {
    id: agent.id,
    name: agent.name,
    email: agent.email,
    role: Role.Agent,
    createdAt: '2026-10-02T09:00:00.000Z',
  },
]

/**
 * TicketPage for `data`, in the cache as ticketLoader leaves it. The admin's
 * page also has the users (for the assignee select). `action` stands in for
 * ticketAction.
 */
function renderTicketPage({
  data = ticket,
  user = testAdmin,
  action,
}: {
  data?: TicketDetail
  user?: TestUser
  action?: (args: ActionFunctionArgs) => Promise<TicketActionData>
} = {}) {
  return renderWithQuery(TicketPage, {
    path: '/tickets/:ticketId',
    url: `/tickets/${data.id}`,
    user,
    action,
    seed: (client) => {
      client.setQueryData(ticketQuery(String(data.id)).queryKey, {
        ticket: data,
      })
      if (user.role === Role.Admin) {
        client.setQueryData(usersQuery.queryKey, { users: staff })
      }
    },
  })
}

/**
 * A stand-in for ticketAction that records each submission (method and
 * fields) and succeeds. Assert on `sent` in the test: an `expect` inside an
 * action would fail in the router, not in the test.
 */
function recordingAction() {
  const sent: { method: string; fields: Record<string, unknown> }[] = []
  const action = vi.fn(
    async ({ request }: ActionFunctionArgs): Promise<TicketActionData> => {
      sent.push({
        method: request.method.toUpperCase(),
        fields: Object.fromEntries(await request.formData()),
      })
      return { ok: true }
    },
  )
  return { action, sent }
}

/** The "Message" section with the email's body. */
function messageSection() {
  return screen.getByRole('region', { name: 'Message' })
}

/** The text of the badges under the title, in order. */
function badges() {
  return Array.from(
    document.querySelectorAll('[data-slot="badge"]'),
    (badge) => badge.textContent,
  )
}

/** The page formats dates in the runner's locale; expect the same. */
function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso))
}

describe('TicketPage', () => {
  test('shows the subject, sender and dates', () => {
    renderTicketPage({
      data: { ...ticket, updatedAt: '2026-12-21T08:30:00.000Z' },
    })

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /^Cannot submit my assignment on Moodle$/,
    )
    expect(screen.getByText(/^From/)).toHaveTextContent(
      'From Lena Fischer (lena.fischer@uni.example)',
    )
    expect(screen.getByText(/^Created/)).toHaveTextContent(
      `Created ${formatDateTime(ticket.createdAt)}`,
    )
    expect(screen.getByText(/^Updated/)).toHaveTextContent(
      `Updated ${formatDateTime('2026-12-21T08:30:00.000Z')}`,
    )
    expect(screen.getByRole('link', { name: 'All tickets' })).toHaveAttribute(
      'href',
      '/tickets',
    )
  })

  test('shows the plain-text body with its line breaks', () => {
    renderTicketPage()
    const body = within(messageSection()).getByText(/The upload fails/)
    expect(body.textContent).toBe(ticket.body)
  })

  test('shows HTML from the email as text and never renders it', () => {
    renderTicketPage({
      data: {
        ...ticket,
        senderName: '<u>Mallory</u>',
        body: 'Hello <b>not bold</b> <img src="x" onerror="alert(1)">',
        bodyHtml: '<p>Hello</p><script>alert(1)</script><img src="x">',
      },
    })

    expect(
      screen.getByText('<u>Mallory</u>', { exact: false }),
    ).toBeInTheDocument()
    const message = messageSection()
    expect(message).toHaveTextContent(
      'Hello <b>not bold</b> <img src="x" onerror="alert(1)">',
    )
    expect(message.querySelector('b, u, img, script, p p')).toBeNull()
    expect(document.querySelector('u, img, script')).toBeNull()
  })

  test('shows the status and category as badges', () => {
    renderTicketPage({
      data: {
        ...ticket,
        status: TicketStatus.Resolved,
        category: TicketCategory.RefundRequest,
      },
    })
    expect(badges()).toEqual(['Resolved', 'Refund Request'])
    // They are shown only; there are no selects to change them.
    expect(
      screen.queryByRole('combobox', { name: /Status|Category/ }),
    ).not.toBeInTheDocument()
  })

  test('an uncategorized ticket shows "Uncategorized"', () => {
    renderTicketPage({ data: { ...ticket, category: null } })
    expect(badges()).toEqual(['Open', 'Uncategorized'])
  })

  describe('as an agent', () => {
    test('an unassigned ticket offers "Assign to me"', () => {
      renderTicketPage({ user: agent })
      expect(screen.getByText('Unassigned')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Assign to me' }),
      ).toBeInTheDocument()
      // Agents can't pick any user.
      expect(
        screen.queryByRole('combobox', { name: 'Assigned to' }),
      ).not.toBeInTheDocument()
    })

    test('their own ticket shows "You" and offers "Unassign"', () => {
      renderTicketPage({
        user: agent,
        data: { ...ticket, assignedTo: { id: agent.id, name: agent.name } },
      })
      expect(screen.getByText('You')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Unassign' }),
      ).toBeInTheDocument()
    })

    test("someone else's ticket shows their name and no buttons", () => {
      renderTicketPage({
        user: agent,
        data: { ...ticket, assignedTo: { id: 'user-cy', name: 'Cy Agent' } },
      })
      expect(screen.getByText('Cy Agent')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Assign|Unassign/ }),
      ).not.toBeInTheDocument()
    })

    test('"Assign to me" sends their id to the action', async () => {
      const user = userEvent.setup()
      const { action, sent } = recordingAction()
      renderTicketPage({ user: agent, action })

      await user.click(screen.getByRole('button', { name: 'Assign to me' }))
      await waitFor(() => expect(sent).toHaveLength(1))
      expect(sent[0]).toEqual({
        method: 'PATCH',
        fields: { assignedToId: agent.id },
      })
    })
  })

  describe('as the admin', () => {
    test('picks the assignee from the agents only; unassigned is empty', () => {
      renderTicketPage()
      const assignee = screen.getByRole('combobox', { name: 'Assigned to' })
      expect(assignee).toHaveValue('')
      expect(
        within(assignee)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['Unassigned', 'Bo Agent'])
    })

    test('an assigned ticket shows its assignee selected', () => {
      renderTicketPage({
        data: { ...ticket, assignedTo: { id: agent.id, name: agent.name } },
      })
      expect(screen.getByRole('combobox', { name: 'Assigned to' })).toHaveValue(
        agent.id,
      )
    })

    test('keeps an assignee who is no longer listed (deleted) selectable', () => {
      renderTicketPage({
        data: { ...ticket, assignedTo: { id: 'user-gone', name: 'Gone User' } },
      })
      const assignee = screen.getByRole('combobox', { name: 'Assigned to' })
      expect(assignee).toHaveValue('user-gone')
      expect(assignee).toHaveDisplayValue('Gone User')
    })
  })

  test('choosing an assignee sends it to the action', async () => {
    const user = userEvent.setup()
    const { action, sent } = recordingAction()
    renderTicketPage({ action })

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Assigned to' }),
      agent.id,
    )
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({
      method: 'PATCH',
      fields: { assignedToId: agent.id },
    })
  })

  test('shows the error when a change is refused', async () => {
    const user = userEvent.setup()
    renderTicketPage({
      action: async () => ({
        ok: false,
        error: 'Someone else changed the assignee.',
      }),
    })

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Assigned to' }),
      agent.id,
    )
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not save the ticket')
    expect(alert).toHaveTextContent('Someone else changed the assignee.')
  })
})
