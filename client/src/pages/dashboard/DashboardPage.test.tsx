import { describe, expect, test } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DASHBOARD_DAYS, Role } from '@helpdesk/shared'
import type { DashboardResponse, TicketsOnDay } from '@helpdesk/shared'
import { dashboardQuery } from '@/pages/dashboard/queries/dashboard'
import { renderWithQuery } from '@/test/render'
import type { TestUser } from '@/test/render'
import { DashboardPage } from './DashboardPage'

const HOUR = 60 * 60_000

/** 30 days ending 30 December 2026, with `counts` by date (others 0). */
function perDay(counts: Record<string, number> = {}): TicketsOnDay[] {
  return Array.from({ length: DASHBOARD_DAYS }, (_, i) => {
    const date = new Date(Date.UTC(2026, 11, 30 - (DASHBOARD_DAYS - 1 - i)))
      .toISOString()
      .slice(0, 10)
    return { date, count: counts[date] ?? 0 }
  })
}

const stats: DashboardResponse = {
  totalTickets: 1234,
  openTickets: 56,
  aiResolvedTickets: 400,
  aiResolvedPercent: (400 / 1234) * 100,
  averageResolutionMs: 3 * HOUR + 25 * 60_000,
  ticketsPerDay: perDay({ '2026-12-01': 3, '2026-12-29': 1, '2026-12-30': 7 }),
}

const empty: DashboardResponse = {
  totalTickets: 0,
  openTickets: 0,
  aiResolvedTickets: 0,
  aiResolvedPercent: null,
  averageResolutionMs: null,
  ticketsPerDay: perDay(),
}

const testAgent: TestUser = {
  id: 'test-agent',
  name: 'Test Agent',
  email: 'agent@example.com',
  role: Role.Agent,
}

function renderPage(data: DashboardResponse, user?: TestUser) {
  renderWithQuery(DashboardPage, {
    path: '/dashboard',
    user,
    seed: (client) => client.setQueryData(dashboardQuery.queryKey, data),
  })
}

/** The value shown on the tile with this label. */
function tile(label: string) {
  return within(screen.getByRole('group', { name: label }))
}

/** The chart's card. */
function chart() {
  return screen.getByRole('region', { name: 'Tickets per day' })
}

/** A day as the chart names it (same format as the component). */
function dayName(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

/**
 * The chart's tooltip, or null. Hidden from screen readers (each bar's name
 * says the same), so it is looked up with `hidden`.
 */
function tooltip() {
  return within(chart()).queryByRole('tooltip', { hidden: true })
}

/** The bar of one day. */
function bar(date: string, count: string) {
  return within(chart()).getByRole('img', {
    name: `${dayName(date)}: ${count}`,
  })
}

describe('DashboardPage', () => {
  test('shows each figure on its own tile', () => {
    renderPage(stats)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeInTheDocument()
    const count = new Intl.NumberFormat()
    expect(
      tile('Total tickets').getByText(count.format(1234)),
    ).toBeInTheDocument()
    expect(tile('Open tickets').getByText('56')).toBeInTheDocument()
    expect(tile('Resolved by AI').getByText('400')).toBeInTheDocument()
    expect(
      tile('Resolved by AI (%)').getByText(
        new Intl.NumberFormat(undefined, {
          style: 'percent',
          maximumFractionDigits: 1,
        }).format(400 / 1234),
      ),
    ).toBeInTheDocument()
    expect(
      tile('Average resolution time').getByText('3h 25m'),
    ).toBeInTheDocument()
  })

  test('shows a dash where there is nothing to compute from yet', () => {
    renderPage(empty)
    expect(tile('Total tickets').getByText('0')).toBeInTheDocument()
    expect(tile('Resolved by AI (%)').getByText('—')).toBeInTheDocument()
    expect(tile('Average resolution time').getByText('—')).toBeInTheDocument()
    expect(
      tile('Average resolution time').getByText('No resolved tickets yet'),
    ).toBeInTheDocument()
  })

  test('agents see the same figures', () => {
    renderPage(stats, testAgent)
    expect(tile('Open tickets').getByText('56')).toBeInTheDocument()
    expect(chart()).toBeInTheDocument()
  })
})

describe('Tickets per day chart', () => {
  test('comes after the figures, with the total for the period', () => {
    renderPage(stats)
    const figures = screen.getByRole('group', { name: 'Total tickets' })
    expect(
      figures.compareDocumentPosition(chart()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      within(chart()).getByText('11 tickets in the last 30 days'),
    ).toBeInTheDocument()
  })

  test('has a bar per day, named with its date and count', () => {
    renderPage(stats)
    expect(within(chart()).getAllByRole('img')).toHaveLength(DASHBOARD_DAYS)
    expect(bar('2026-12-30', '7 tickets')).toBeInTheDocument()
    expect(bar('2026-12-29', '1 ticket')).toBeInTheDocument()
    expect(bar('2026-12-01', '3 tickets')).toBeInTheDocument()
    expect(bar('2026-12-15', '0 tickets')).toBeInTheDocument()
  })

  test('scales the bars to the tallest day', () => {
    renderPage(stats)
    // 7 tickets: gridlines 0, 2, 4, 6, 8, so 8 is the top.
    const height = (date: string, count: string) =>
      (bar(date, count).firstElementChild as HTMLElement).style.height
    expect(height('2026-12-30', '7 tickets')).toBe(`${(7 / 8) * 100}%`)
    expect(height('2026-12-15', '0 tickets')).toBe('0%')
  })

  test('shows a tooltip with the day and count on hover', async () => {
    const user = userEvent.setup()
    renderPage(stats)
    expect(tooltip()).toBeNull()
    await user.hover(bar('2026-12-01', '3 tickets'))
    expect(tooltip()).toHaveTextContent(`${dayName('2026-12-01')}3 tickets`)
    await user.unhover(bar('2026-12-01', '3 tickets'))
    expect(tooltip()).toBeNull()
  })

  test('one tab stop (today), then arrow keys move between days', async () => {
    const user = userEvent.setup()
    renderPage(stats)
    const today = bar('2026-12-30', '7 tickets')
    expect(today).toHaveAttribute('tabindex', '0')
    expect(bar('2026-12-29', '1 ticket')).toHaveAttribute('tabindex', '-1')

    today.focus()
    await user.keyboard('{ArrowLeft}')
    expect(bar('2026-12-29', '1 ticket')).toHaveFocus()
    expect(tooltip()).toHaveTextContent(`${dayName('2026-12-29')}1 ticket`)
    await user.keyboard('{Home}')
    expect(within(chart()).getAllByRole('img')[0]).toHaveFocus()
  })

  test('without tickets, says so and draws no bars', () => {
    renderPage(empty)
    expect(
      within(chart()).getByText('0 tickets in the last 30 days'),
    ).toBeInTheDocument()
    for (const day of within(chart()).getAllByRole('img')) {
      expect((day.firstElementChild as HTMLElement).style.height).toBe('0%')
    }
  })
})
