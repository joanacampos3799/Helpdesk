import { describe, expect, test } from 'vitest'
import { screen, within } from '@testing-library/react'
import { Role } from '@helpdesk/shared'
import { renderWithQuery, testAdmin } from '@/test/render'
import type { TestUser } from '@/test/render'
import { AppLayout } from './AppLayout'

const agent: TestUser = {
  id: 'user-bo',
  name: 'Bo Agent',
  email: 'bo@example.com',
  role: Role.Agent,
}

function nav() {
  return screen.getByRole('navigation')
}

describe('AppLayout', () => {
  test("shows the user's name and a Sign out button that posts to /logout", () => {
    renderWithQuery(AppLayout, { user: agent })

    expect(within(nav()).getByText('Bo Agent')).toBeInTheDocument()
    const signOut = within(nav()).getByRole('button', { name: 'Sign out' })
    const form = signOut.closest('form')
    expect(form).toHaveAttribute('action', '/logout')
    expect(form).toHaveAttribute('method', 'post')
  })

  test('the admin sees the Users link, marked as the current page on /users', () => {
    renderWithQuery(AppLayout, { path: '/users', user: testAdmin })

    expect(within(nav()).getByRole('link', { name: 'Users' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      within(nav()).getByRole('link', { name: 'Tickets' }),
    ).not.toHaveAttribute('aria-current')
  })

  test('elsewhere the Users link is not marked current', () => {
    renderWithQuery(AppLayout, { path: '/tickets', user: testAdmin })
    expect(
      within(nav()).getByRole('link', { name: 'Users' }),
    ).not.toHaveAttribute('aria-current')
  })

  test('an agent sees the Dashboard and Tickets links but no Users link', () => {
    renderWithQuery(AppLayout, { user: agent })
    expect(
      within(nav()).getByRole('link', { name: 'Dashboard' }),
    ).toHaveAttribute('href', '/dashboard')
    expect(
      within(nav()).getByRole('link', { name: 'Tickets' }),
    ).toBeInTheDocument()
    expect(within(nav()).queryByRole('link', { name: 'Users' })).toBeNull()
  })
})
