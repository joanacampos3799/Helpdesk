import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Role, TicketCategory, TicketStatus } from '@helpdesk/shared'
import type {
  TicketListItem,
  TicketsResponse,
  UserListItem,
} from '@helpdesk/shared'
import { ticketsQuery } from '@/pages/tickets/queries/tickets'
import { parseTicketListParams } from '@/pages/tickets/tickets'
import { usersQuery } from '@/pages/users/queries/users'
import { renderWithQuery, testAdmin } from '@/test/render'
import type { TestUser } from '@/test/render'
import { TicketsPage } from './TicketsPage'

const resolved: TicketListItem = {
  id: 12,
  subject: 'Refund for the cancelled workshop',
  status: TicketStatus.Resolved,
  category: TicketCategory.RefundRequest,
  senderEmail: 'sam@uni.example',
  senderName: 'Sam Student',
  assignedTo: { id: 'user-bo', name: 'Bo Agent' },
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
}

const uncategorized: TicketListItem = {
  id: 7,
  subject: 'Exam timetable clash',
  status: TicketStatus.Open,
  category: null,
  senderEmail: 'lena@uni.example',
  senderName: 'Lena Fischer',
  assignedTo: null,
  createdAt: '2026-11-20T15:30:00.000Z',
  updatedAt: '2026-11-20T15:30:00.000Z',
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
    id: 'user-bo',
    name: 'Bo Agent',
    email: 'bo@example.com',
    role: Role.Agent,
    createdAt: '2026-10-02T09:00:00.000Z',
  },
]

/** One page of results, as GET /api/tickets returns it. */
function page(
  tickets: TicketListItem[],
  { total = tickets.length, page = 1, pageSize = 25 } = {},
): TicketsResponse {
  return { tickets, total, page, pageSize }
}

/**
 * TicketsPage at `url`, with `pages` in the cache as ticketsLoader would
 * leave them: keys are search strings (`''`, `'status=open'`...), parsed the
 * way the page parses its URL. A test that changes the URL seeds the page it
 * navigates to as well, since nothing is fetched.
 */
function renderTicketsPage({
  url = '/tickets',
  pages,
  user = testAdmin,
}: {
  url?: string
  pages: Record<string, TicketsResponse>
  user?: TestUser
}) {
  return renderWithQuery(TicketsPage, {
    path: '/tickets',
    url,
    user,
    seed: (client) => {
      for (const [search, response] of Object.entries(pages)) {
        const query = parseTicketListParams(new URLSearchParams(search))
        client.setQueryData(ticketsQuery(query).queryKey, response)
      }
      // Only the admin's page loads the users (an agent's cache never has them).
      if (user.role === Role.Admin) {
        client.setQueryData(usersQuery.queryKey, { users: staff })
      }
    },
  })
}

/** The current URL's search params. */
function searchParams(router: { state: { location: { search: string } } }) {
  return new URLSearchParams(router.state.location.search)
}

/** Table rows without the header row. */
function bodyRows() {
  return screen.getAllByRole('row').slice(1)
}

/** The page formats dates in the runner's locale; expect the same. */
function formatDate(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(iso),
  )
}

describe('TicketsPage', () => {
  test('shows each ticket with its fields', () => {
    renderTicketsPage({ pages: { '': page([resolved, uncategorized]) } })

    expect(bodyRows()).toHaveLength(2)
    const [first, second] = bodyRows()

    const row = within(first!)
    expect(row.getByText('#12')).toBeInTheDocument()
    expect(
      row.getByRole('link', { name: 'Refund for the cancelled workshop' }),
    ).toHaveAttribute('href', '/tickets/12')
    expect(row.getByText('Sam Student')).toBeInTheDocument()
    expect(row.getByText('sam@uni.example')).toBeInTheDocument()
    expect(row.getByText('Resolved')).toBeInTheDocument()
    expect(row.getByText('Refund Request')).toBeInTheDocument()
    expect(row.getByText('Bo Agent')).toBeInTheDocument()
    expect(
      row.getByText(formatDate('2026-12-01T09:00:00.000Z')),
    ).toBeInTheDocument()

    expect(second).toHaveTextContent('Open')
    expect(second).toHaveTextContent('Uncategorized')
    expect(second).toHaveTextContent('Unassigned')
  })

  test('shows the ticket count, singular and plural', () => {
    renderTicketsPage({ pages: { '': page([resolved], { total: 1 }) } })
    expect(screen.getByText('1 ticket')).toBeInTheDocument()
  })

  test('shows the total across pages, not just this page', () => {
    renderTicketsPage({
      pages: { '': page([resolved, uncategorized], { total: 60 }) },
    })
    expect(screen.getByText('60 tickets')).toBeInTheDocument()
  })

  test('shows a message when no tickets match', () => {
    renderTicketsPage({ pages: { '': page([]) } })
    expect(screen.getByText('0 tickets')).toBeInTheDocument()
    expect(
      screen.getByText('No tickets match these filters.'),
    ).toBeInTheDocument()
  })

  test('is sorted newest first by default, and a header click sorts by it', async () => {
    const user = userEvent.setup()
    const { router } = renderTicketsPage({
      pages: {
        '': page([resolved, uncategorized]),
        'sort=subject&order=asc': page([uncategorized, resolved]),
      },
    })

    const createdHeader = screen.getByRole('columnheader', { name: /Created/ })
    expect(createdHeader).toHaveAttribute('aria-sort', 'descending')

    await user.click(screen.getByRole('button', { name: /Subject/ }))

    const params = searchParams(router)
    expect(params.get('sort')).toBe('subject')
    expect(params.get('order')).toBe('asc')
    expect(
      screen.getByRole('columnheader', { name: /Subject/ }),
    ).toHaveAttribute('aria-sort', 'ascending')
    expect(bodyRows()[0]).toHaveTextContent('Exam timetable clash')
  })

  test('a filter goes into the URL and goes back to the first page', async () => {
    const user = userEvent.setup()
    const { router } = renderTicketsPage({
      url: '/tickets?page=2',
      pages: {
        'page=2': page([uncategorized], { total: 30, page: 2 }),
        'status=resolved': page([resolved]),
      },
    })

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Status' }),
      TicketStatus.Resolved,
    )

    const params = searchParams(router)
    expect(params.get('status')).toBe(TicketStatus.Resolved)
    expect(params.has('page')).toBe(false)
    expect(screen.getByText('1 ticket')).toBeInTheDocument()
  })

  test('the filters show the values from the URL', () => {
    renderTicketsPage({
      url: '/tickets?status=open&category=none&assignee=unassigned&q=exam',
      pages: {
        'status=open&category=none&assignee=unassigned&q=exam': page([
          uncategorized,
        ]),
      },
    })

    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('open')
    expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue(
      'none',
    )
    expect(screen.getByRole('combobox', { name: 'Assignee' })).toHaveValue(
      'unassigned',
    )
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue(
      'exam',
    )
  })

  test('searches once typing pauses', async () => {
    const user = userEvent.setup()
    const { router } = renderTicketsPage({
      pages: {
        '': page([resolved, uncategorized]),
        'q=exam': page([uncategorized]),
      },
    })

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'exam')

    await waitFor(() => expect(searchParams(router).get('q')).toBe('exam'))
    expect(screen.getByText('1 ticket')).toBeInTheDocument()
  })

  test('pages through the results', async () => {
    const user = userEvent.setup()
    const { router } = renderTicketsPage({
      pages: {
        '': page([resolved], { total: 60 }),
        'page=2': page([uncategorized], { total: 60, page: 2 }),
      },
    })

    const pagination = within(
      screen.getByRole('navigation', { name: 'Pagination' }),
    )
    expect(pagination.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(
      pagination.getByRole('button', { name: 'Previous page' }),
    ).toBeDisabled()

    await user.click(pagination.getByRole('button', { name: 'Next page' }))

    expect(searchParams(router).get('page')).toBe('2')
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument()
    expect(bodyRows()[0]).toHaveTextContent('Exam timetable clash')
  })

  test('hides the pagination when everything fits on one page', () => {
    renderTicketsPage({ pages: { '': page([resolved, uncategorized]) } })
    expect(
      screen.queryByRole('navigation', { name: 'Pagination' }),
    ).not.toBeInTheDocument()
  })

  test('the admin can filter by any user', () => {
    renderTicketsPage({ pages: { '': page([resolved]) } })
    const assignee = within(screen.getByRole('combobox', { name: 'Assignee' }))
    expect(assignee.getByRole('option', { name: 'Me' })).toBeInTheDocument()
    expect(
      assignee.getByRole('option', { name: 'Bo Agent' }),
    ).toBeInTheDocument()
  })

  test('an agent can filter by themselves or unassigned, not by other users', () => {
    renderTicketsPage({ pages: { '': page([resolved]) }, user: agent })
    const assignee = within(screen.getByRole('combobox', { name: 'Assignee' }))
    expect(
      assignee.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Anyone', 'Me', 'Unassigned'])
  })

  test('ignores invalid values in the URL instead of failing', () => {
    renderTicketsPage({
      url: '/tickets?status=bogus&page=0&sort=password',
      pages: { '': page([resolved]) },
    })
    expect(screen.getByText('1 ticket')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('')
  })
})
