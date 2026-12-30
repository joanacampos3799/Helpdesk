import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunctionArgs } from 'react-router'
import {
  AI_AGENT_ID,
  Role,
  SenderType,
  TicketCategory,
  TicketStatus,
} from '@helpdesk/shared'
import type { TicketDetail, TicketReply, UserListItem } from '@helpdesk/shared'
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
  replies: [],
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
  {
    id: AI_AGENT_ID,
    name: 'AI',
    email: 'ai@helpdesk.invalid',
    role: Role.Agent,
    createdAt: '2026-10-03T09:00:00.000Z',
  },
]

/** Assigned to the AI agent (as an auto-resolved ticket is). */
const aiAssignee = { id: AI_AGENT_ID, name: 'AI' }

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

function statusSelect() {
  return screen.getByRole('combobox', { name: 'Status' })
}

function categorySelect() {
  return screen.getByRole('combobox', { name: 'Category' })
}

/** The text of a select's options, in order. */
function optionLabels(select: HTMLElement) {
  return within(select)
    .getAllByRole('option')
    .map((option) => option.textContent)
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

  test('shows the status and category in selects offering every value', () => {
    renderTicketPage({
      data: {
        ...ticket,
        status: TicketStatus.Resolved,
        category: TicketCategory.RefundRequest,
      },
    })
    expect(statusSelect()).toHaveDisplayValue('Resolved')
    expect(optionLabels(statusSelect())).toEqual(['Open', 'Resolved', 'Closed'])
    expect(categorySelect()).toHaveDisplayValue('Refund Request')
    expect(optionLabels(categorySelect())).toEqual([
      'Uncategorized',
      'General Question',
      'Technical Question',
      'Refund Request',
    ])
  })

  test('every dropdown is in the "Ticket properties" column, not with the message', () => {
    renderTicketPage()
    const properties = screen.getByRole('complementary', {
      name: 'Ticket properties',
    })
    for (const name of ['Status', 'Category', 'Assigned to']) {
      expect(properties).toContainElement(
        screen.getByRole('combobox', { name }),
      )
    }
    expect(screen.getAllByRole('combobox')).toHaveLength(3)
    expect(properties).not.toContainElement(messageSection())
  })

  test('an uncategorized ticket shows "Uncategorized"', () => {
    renderTicketPage({ data: { ...ticket, category: null } })
    expect(categorySelect()).toHaveValue('')
    expect(categorySelect()).toHaveDisplayValue('Uncategorized')
  })

  // Agents and the admin may both change status and category.
  for (const user of [agent, testAdmin]) {
    test(`as ${user.role}, choosing a status sends only the status`, async () => {
      const events = userEvent.setup()
      const { action, sent } = recordingAction()
      renderTicketPage({ user, action })

      await events.selectOptions(statusSelect(), TicketStatus.Resolved)
      await waitFor(() => expect(sent).toHaveLength(1))
      expect(sent[0]).toEqual({
        method: 'PATCH',
        fields: { status: TicketStatus.Resolved },
      })
    })
  }

  test('choosing a category sends it; "Uncategorized" sends an empty value', async () => {
    const user = userEvent.setup()
    const { action, sent } = recordingAction()
    renderTicketPage({ action })

    await user.selectOptions(categorySelect(), TicketCategory.TechnicalQuestion)
    await waitFor(() => expect(sent).toHaveLength(1))
    await user.selectOptions(categorySelect(), '')
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent).toEqual([
      {
        method: 'PATCH',
        fields: { category: TicketCategory.TechnicalQuestion },
      },
      { method: 'PATCH', fields: { category: '' } },
    ])
  })

  test('shows the error when a status change is refused', async () => {
    const user = userEvent.setup()
    renderTicketPage({
      action: async () => ({ ok: false, error: 'Ticket not found.' }),
    })

    await user.selectOptions(statusSelect(), TicketStatus.Closed)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not save the ticket')
    expect(alert).toHaveTextContent('Ticket not found.')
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

    test('a ticket the AI agent holds shows "AI" and offers "Assign to me"', async () => {
      const user = userEvent.setup()
      const { action, sent } = recordingAction()
      renderTicketPage({
        user: agent,
        action,
        data: { ...ticket, assignedTo: aiAssignee },
      })
      expect(screen.getByText('AI')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Unassign' }),
      ).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Assign to me' }))
      await waitFor(() => expect(sent).toHaveLength(1))
      expect(sent[0]!.fields).toEqual({ assignedToId: agent.id })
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
    test('a ticket the AI agent holds shows "AI" selected, but AI is offered only then', () => {
      renderTicketPage({ data: { ...ticket, assignedTo: aiAssignee } })
      const assignee = screen.getByRole('combobox', { name: 'Assigned to' })
      expect(assignee).toHaveValue(AI_AGENT_ID)
      expect(assignee).toHaveDisplayValue('AI')
    })

    test('picks the assignee from the agents only (not the AI); unassigned is empty', () => {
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

test('shows the "Summarize" button below the message and above the replies, for agents and the admin', () => {
  for (const user of [testAdmin, agent]) {
    const { unmount } = renderTicketPage({ user })
    const button = screen.getByRole('button', { name: 'Summarize' })
    const replies = screen.getByRole('region', { name: 'Conversation' })
    expect(
      messageSection().compareDocumentPosition(button) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      button.compareDocumentPosition(replies) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      within(messageSection()).queryByRole('button', { name: 'Summarize' }),
    ).toBeNull()
    unmount()
  }
})

describe('replies', () => {
  const replies: TicketReply[] = [
    {
      id: 1,
      senderType: SenderType.Agent,
      body: 'Hi Lena,\n\nWhich browser do you use?',
      bodyHtml: null,
      createdAt: '2026-12-20T14:00:00.000Z',
    },
    {
      id: 2,
      senderType: SenderType.Student,
      body: 'Firefox.',
      bodyHtml: null,
      createdAt: '2026-12-20T15:00:00.000Z',
    },
    {
      id: 3,
      senderType: SenderType.Agent,
      body: 'Please try again now.',
      bodyHtml: null,
      createdAt: '2026-12-20T15:30:00.000Z',
    },
  ]

  function repliesSection() {
    return screen.getByRole('region', { name: 'Conversation' })
  }

  function replyBox() {
    return screen.getByRole('textbox', { name: 'Your reply' })
  }

  test('shows "No replies yet." for a ticket without replies', () => {
    renderTicketPage()
    expect(within(repliesSection()).getByText('No replies yet.')).toBeVisible()
    expect(within(repliesSection()).queryByRole('listitem')).toBeNull()
  })

  test('shows the thread below the message, in order, with sender, time and body', () => {
    renderTicketPage({ data: { ...ticket, replies } })

    expect(
      messageSection().compareDocumentPosition(repliesSection()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const items = within(repliesSection()).getAllByRole('listitem')
    expect(items).toHaveLength(3)

    const first = within(items[0]!).getByRole('article', {
      name: 'Agent reply',
    })
    expect(first).toHaveTextContent(formatDateTime(replies[0]!.createdAt))
    expect(within(first).getByText(/Which browser/).textContent).toBe(
      replies[0]!.body,
    )

    const second = within(items[1]!).getByRole('article', {
      name: 'Reply from Lena Fischer',
    })
    expect(second).toHaveTextContent('Firefox.')
    expect(second).toHaveTextContent(formatDateTime(replies[1]!.createdAt))

    const third = within(items[2]!).getByRole('article', {
      name: 'Agent reply',
    })
    expect(third).toHaveTextContent('Please try again now.')
    expect(screen.queryByText('No replies yet.')).toBeNull()
  })

  test("labels each reply as the student's or an agent's", () => {
    renderTicketPage({ data: { ...ticket, replies } })
    const items = within(repliesSection()).getAllByRole('listitem')

    // The student is named after the ticket's sender.
    const labels = items.map((item) => {
      const article = within(item).getByRole('article')
      return within(article).getByText(/^(Agent|Student)$/).textContent
    })
    expect(labels).toEqual(['Agent', 'Student', 'Agent'])
    expect(
      within(items[1]!).getByRole('article', {
        name: `Reply from ${ticket.senderName}`,
      }),
    ).toBeInTheDocument()
  })

  test('shows a reply containing HTML as text', () => {
    renderTicketPage({
      data: {
        ...ticket,
        replies: [{ ...replies[0]!, body: '<b>bold</b><img src="x">' }],
      },
    })
    expect(repliesSection()).toHaveTextContent('<b>bold</b><img src="x">')
    expect(repliesSection().querySelector('b, img')).toBeNull()
  })

  for (const user of [agent, testAdmin]) {
    test(`as ${user.role}, sends the reply with POST and empties the box`, async () => {
      const events = userEvent.setup()
      const { action, sent } = recordingAction()
      renderTicketPage({ user, action })

      await events.type(replyBox(), 'Thanks, fixed now.')
      await events.click(screen.getByRole('button', { name: 'Send reply' }))

      await waitFor(() => expect(sent).toHaveLength(1))
      expect(sent[0]).toEqual({
        method: 'POST',
        fields: { body: 'Thanks, fixed now.' },
      })
      await waitFor(() => expect(replyBox()).toHaveValue(''))
    })
  }

  // Validation, the sending state and refusals: ReplyForm.test.tsx.
})
