// jsdom, not happy-dom: the formatted view runs DOMPurify, which doesn't work
// correctly under happy-dom (see ui/SafeHtml.test.tsx).
// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SenderType, TicketCategory, TicketStatus } from '@helpdesk/shared'
import type { TicketDetail, TicketReply } from '@helpdesk/shared'
import { renderWithQuery } from '@/test/render'
import { TicketReplies } from './TicketReplies'

const studentReply: TicketReply = {
  id: 2,
  senderType: SenderType.Student,
  body: 'Firefox, version 140.',
  bodyHtml: '<p><strong>Firefox</strong>, version 140.</p>',
  createdAt: '2026-12-20T15:00:00.000Z',
}

const agentReply: TicketReply = {
  id: 1,
  senderType: SenderType.Agent,
  body: 'Which browser do you use?',
  bodyHtml: null,
  createdAt: '2026-12-20T14:00:00.000Z',
}

const ticket: TicketDetail = {
  id: 41,
  subject: 'Cannot submit my assignment on Moodle',
  status: TicketStatus.Open,
  category: TicketCategory.GeneralQuestion,
  senderEmail: 'lena.fischer@uni.example',
  senderName: 'Lena Fischer',
  assignedTo: null,
  body: 'The upload fails.',
  bodyHtml: null,
  replies: [agentReply, studentReply],
  createdAt: '2026-12-20T13:13:13.000Z',
  updatedAt: '2026-12-20T15:00:00.000Z',
}

/** TicketReplies in a route (its ReplyForm needs one) for `replies`. */
function renderReplies(replies: TicketReply[] = ticket.replies) {
  renderWithQuery(() => <TicketReplies ticket={{ ...ticket, replies }} />, {
    path: '/tickets/:ticketId',
    url: `/tickets/${ticket.id}`,
  })
}

function studentArticle() {
  return screen.getByRole('article', { name: 'Reply from Lena Fischer' })
}

describe('TicketReplies', () => {
  test('labels a reply the AI wrote from the knowledge base', () => {
    const aiReply: TicketReply = {
      id: 3,
      senderType: SenderType.Ai,
      body: 'Click Forgot Password on the login page.',
      bodyHtml: null,
      createdAt: '2026-12-20T13:14:00.000Z',
    }
    renderReplies([aiReply])
    const article = screen.getByRole('article', { name: 'AI reply' })
    expect(within(article).getByText('AI')).toBeInTheDocument()
    expect(article).toHaveTextContent(
      'Click Forgot Password on the login page.',
    )
    expect(screen.queryByRole('article', { name: 'Agent reply' })).toBeNull()
  })

  test('offers the formatted view only for a reply with HTML', () => {
    renderReplies()
    const agent = screen.getByRole('article', { name: 'Agent reply' })
    expect(within(agent).queryByRole('button')).toBeNull()
    expect(
      within(studentArticle()).getByRole('button', { name: 'Plain text' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(studentArticle()).getByText(studentReply.body),
    ).toBeInTheDocument()
    expect(studentArticle().querySelector('strong')).toBeNull()
  })

  test("switches a student's reply to formatted and back", async () => {
    const user = userEvent.setup()
    renderReplies()
    const article = studentArticle()

    await user.click(within(article).getByRole('button', { name: 'Formatted' }))
    expect(within(article).getByText('Firefox').tagName).toBe('STRONG')

    await user.click(
      within(article).getByRole('button', { name: 'Plain text' }),
    )
    expect(within(article).getByText(studentReply.body)).toBeInTheDocument()
    expect(article.querySelector('strong')).toBeNull()
  })

  test('formats a reply without its scripts, images or handlers', async () => {
    const user = userEvent.setup()
    renderReplies([
      {
        ...studentReply,
        bodyHtml:
          '<p onclick="alert(1)">Hi</p><script>alert(1)</script>' +
          '<img src="x" onerror="alert(1)">',
      },
    ])
    const article = studentArticle()
    await user.click(within(article).getByRole('button', { name: 'Formatted' }))

    expect(within(article).getByText('Hi')).not.toHaveAttribute('onclick')
    expect(article.querySelector('script, img, [onerror]')).toBeNull()
  })

  test('each reply keeps its own view', async () => {
    const user = userEvent.setup()
    renderReplies([studentReply, { ...studentReply, id: 3 }])
    const [first, second] = screen.getAllByRole('article', {
      name: 'Reply from Lena Fischer',
    })

    await user.click(within(first!).getByRole('button', { name: 'Formatted' }))
    expect(first!.querySelector('strong')).not.toBeNull()
    expect(second!.querySelector('strong')).toBeNull()
  })
})
