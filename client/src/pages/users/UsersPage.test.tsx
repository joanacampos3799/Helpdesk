import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event'
import { AI_AGENT_ID, Role } from '@helpdesk/shared'
import type { UserListItem } from '@helpdesk/shared'
import { usersQuery } from '@/pages/users/queries/users'
import { renderWithQuery } from '@/test/render'
import { UsersPage } from './UsersPage'

const admin: UserListItem = {
  id: 'user-admin',
  name: 'Amy Admin',
  email: 'amy@example.com',
  role: Role.Admin,
  createdAt: '2026-12-01T09:00:00.000Z',
}

const agent: UserListItem = {
  id: 'user-agent',
  name: 'Zoe Agent',
  email: 'zoe@example.com',
  role: Role.Agent,
  createdAt: '2026-12-10T15:30:00.000Z',
}

/** The page formats dates in the runner's locale; expect the same. */
function formatDate(iso: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(iso),
  )
}

/** UsersPage with `users` in the cache, as usersLoader leaves them. */
function renderUsersPage({
  users,
  currentUser = admin,
}: {
  users: UserListItem[]
  currentUser?: UserListItem
}) {
  return renderWithQuery(UsersPage, {
    path: '/users',
    user: currentUser,
    seed: (client) => client.setQueryData(usersQuery.queryKey, { users }),
  })
}

/** Table rows without the header row. */
function bodyRows() {
  return screen.getAllByRole('row').slice(1)
}

describe('UsersPage', () => {
  test('shows each user with name, email, role and created date', () => {
    renderUsersPage({ users: [admin, agent] })

    const [adminRow, agentRow] = bodyRows()
    expect(bodyRows()).toHaveLength(2)

    expect(adminRow).toHaveTextContent('Amy Admin')
    expect(within(adminRow!).getByText('amy@example.com')).toBeInTheDocument()
    expect(within(adminRow!).getByText('Admin')).toBeInTheDocument()
    expect(
      within(adminRow!).getByText(formatDate(admin.createdAt)),
    ).toHaveAttribute('datetime', admin.createdAt)

    expect(agentRow).toHaveTextContent('Zoe Agent')
    expect(within(agentRow!).getByText('zoe@example.com')).toBeInTheDocument()
    expect(within(agentRow!).getByText('Agent')).toBeInTheDocument()
    expect(
      within(agentRow!).getByText(formatDate(agent.createdAt)),
    ).toHaveAttribute('datetime', agent.createdAt)
  })

  test('has a column header for each field', () => {
    renderUsersPage({ users: [admin] })

    const headers = screen
      .getAllByRole('columnheader')
      .map((header) => header.textContent)
    // "Actions" is for screen readers only; the column holds the edit buttons.
    expect(headers).toEqual(['Name', 'Email', 'Role', 'Created', 'Actions'])
  })

  test('each row has an edit button named after its user', () => {
    renderUsersPage({ users: [admin, agent] })

    const [adminRow, agentRow] = bodyRows()
    expect(
      within(adminRow!).getByRole('button', { name: 'Edit Amy Admin' }),
    ).toBeInTheDocument()
    expect(
      within(agentRow!).getByRole('button', { name: 'Edit Zoe Agent' }),
    ).toBeInTheDocument()
  })

  test('agents can be deleted, the admin cannot', () => {
    renderUsersPage({ users: [admin, agent] })

    const [adminRow, agentRow] = bodyRows()
    expect(
      within(agentRow!).getByRole('button', { name: 'Delete Zoe Agent' }),
    ).toBeInTheDocument()
    expect(
      within(adminRow!).queryByRole('button', { name: /delete/i }),
    ).not.toBeInTheDocument()
  })

  test('the AI agent is listed but has no edit or delete button', () => {
    const ai: UserListItem = {
      id: AI_AGENT_ID,
      name: 'AI',
      email: 'ai@helpdesk.invalid',
      role: Role.Agent,
      createdAt: '2026-12-30T09:00:00.000Z',
    }
    renderUsersPage({ users: [ai, admin, agent] })

    const [aiRow] = bodyRows()
    expect(aiRow).toHaveTextContent('AI')
    expect(within(aiRow!).queryByRole('button')).not.toBeInTheDocument()
  })

  test("a row's delete button asks to confirm deleting that user", async () => {
    const user = userEvent.setup()
    renderUsersPage({ users: [admin, agent] })

    await user.click(
      within(bodyRows()[1]!).getByRole('button', { name: 'Delete Zoe Agent' }),
    )

    expect(
      screen.getByRole('alertdialog', { name: 'Delete user' }),
    ).toHaveTextContent('Delete Zoe Agent (zoe@example.com)?')
  })

  test("a row's edit button opens a dialog with that user's data", async () => {
    const user = userEvent.setup()
    renderUsersPage({ users: [admin, agent] })

    const agentRow = bodyRows()[1]!
    await user.click(
      within(agentRow).getByRole('button', { name: 'Edit Zoe Agent' }),
    )

    const dialog = screen.getByRole('dialog', { name: 'Edit user' })
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Zoe Agent')
    expect(within(dialog).getByLabelText('Email')).toHaveValue(
      'zoe@example.com',
    )
    expect(within(dialog).getByLabelText('Password')).toHaveValue('')
  })

  test('keeps the order the API sends (sorted by name)', () => {
    renderUsersPage({ users: [agent, admin] })

    const [first, second] = bodyRows()
    expect(first).toHaveTextContent('Zoe Agent')
    expect(second).toHaveTextContent('Amy Admin')
  })

  test('marks only the signed-in user with "(you)"', () => {
    renderUsersPage({ users: [admin, agent], currentUser: admin })

    const [adminRow, agentRow] = bodyRows()
    expect(within(adminRow!).getByText('(you)')).toBeInTheDocument()
    expect(within(agentRow!).queryByText('(you)')).not.toBeInTheDocument()
  })

  test('has a "Create user" button above the list', () => {
    renderUsersPage({ users: [admin] })

    const button = screen.getByRole('button', { name: 'Create user' })
    expect(
      button.compareDocumentPosition(screen.getByRole('table')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  test('shows how many users there are', () => {
    renderUsersPage({ users: [admin, agent] })
    expect(screen.getByText('2 users')).toBeInTheDocument()
  })

  test('uses the singular for one user', () => {
    renderUsersPage({ users: [admin] })
    expect(screen.getByText('1 user')).toBeInTheDocument()
  })

  test('shows a message when there are no users', () => {
    renderUsersPage({ users: [] })

    expect(screen.getByText('0 users')).toBeInTheDocument()
    expect(screen.getByText('No users yet.')).toBeInTheDocument()
    expect(bodyRows()).toHaveLength(1)
  })
})

describe('UsersPage create user dialog', () => {
  /**
   * While the modal is open, Radix sets `pointer-events: none` on the page
   * behind it. user-event would refuse to click there, so the check is off:
   * the click lands outside the dialog as a real one would.
   */
  function setup() {
    const user = userEvent.setup({
      pointerEventsCheck: PointerEventsCheckLevel.Never,
    })
    renderUsersPage({ users: [admin, agent] })
    return { user }
  }

  async function openDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Create user' }))
    return screen.getByRole('dialog', { name: 'Create user' })
  }

  test('is hidden until the button is clicked', () => {
    setup()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('clicking the button shows the dialog', async () => {
    const { user } = setup()

    const dialog = await openDialog(user)

    expect(dialog).toBeVisible()
    expect(within(dialog).getByLabelText('Name')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Password')).toBeInTheDocument()
  })

  test('clicking outside the dialog hides it', async () => {
    const { user } = setup()
    await openDialog(user)

    // The page heading is behind the modal (hidden from the accessibility
    // tree while it is open), so clicking it is a click outside the dialog.
    await user.click(
      screen.getByRole('heading', { name: 'Users', hidden: true }),
    )

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  test('pressing Escape hides the dialog', async () => {
    const { user } = setup()
    await openDialog(user)

    await user.keyboard('{Escape}')

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  test('clicking inside the dialog keeps it open', async () => {
    const { user } = setup()
    const dialog = await openDialog(user)

    await user.click(within(dialog).getByLabelText('Name'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
