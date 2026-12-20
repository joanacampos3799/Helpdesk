import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Role } from '@helpdesk/shared'
import type { UserListItem } from '@helpdesk/shared'
import type { UserActionData } from '@/pages/users/users'
import { renderWithQuery } from '@/test/render'
import { EditUserDialog } from './EditUserDialog'

// The form's own behaviour (validation, submitted values, errors) is tested
// in UserForm.test.tsx; these tests cover the dialog around it.

const agent: UserListItem = {
  id: 'user-agent',
  name: 'Zoe Agent',
  email: 'zoe@example.com',
  role: Role.Agent,
  createdAt: '2026-12-10T15:30:00.000Z',
}

/** The edit dialog for `agent`; `action` is the /users/:userId action. */
function renderDialog(
  action: () => Promise<UserActionData> = async () => ({ ok: true }),
) {
  const user = userEvent.setup()
  function Dialog() {
    return <EditUserDialog user={agent} />
  }
  renderWithQuery(Dialog, {
    path: '/users',
    routes: [{ path: '/users/:userId', action: vi.fn(action) }],
  })
  return { user }
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Edit Zoe Agent' }))
  return screen.getByRole('dialog', { name: 'Edit user' })
}

describe('EditUserDialog', () => {
  test('the pencil button is named after the user and opens the form', async () => {
    const { user } = renderDialog()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await openDialog(user)

    expect(screen.getByLabelText('Name')).toHaveValue('Zoe Agent')
    expect(screen.getByLabelText('Email')).toHaveValue('zoe@example.com')
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  test('closes when the change is saved', async () => {
    const { user } = renderDialog()
    await openDialog(user)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  test('stays open when saving fails', async () => {
    const { user } = renderDialog(async () => ({
      ok: false,
      error: 'A user with this email already exists.',
    }))
    await openDialog(user)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await screen.findByText('A user with this email already exists.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  test('Cancel discards the changes', async () => {
    const { user } = renderDialog()
    await openDialog(user)
    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Not saved')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await openDialog(user)
    expect(screen.getByLabelText('Name')).toHaveValue('Zoe Agent')
  })
})
