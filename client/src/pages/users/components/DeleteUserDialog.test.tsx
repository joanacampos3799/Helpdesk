import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Role } from '@helpdesk/shared'
import type { UserListItem } from '@helpdesk/shared'
import type { UserActionData } from '@/pages/users/users'
import { renderWithQuery } from '@/test/render'
import { DeleteUserDialog } from './DeleteUserDialog'

const agent: UserListItem = {
  id: 'user-agent',
  name: 'Zoe Agent',
  email: 'zoe@example.com',
  role: Role.Agent,
  createdAt: '2026-12-10T15:30:00.000Z',
}

/** The delete dialog for `agent`; `action` is the /users/:userId action. */
function renderDialog(
  action: () => Promise<UserActionData> = async () => ({ ok: true }),
) {
  const user = userEvent.setup()
  const actionMock = vi.fn(action)
  function Dialog() {
    return <DeleteUserDialog user={agent} />
  }
  renderWithQuery(Dialog, {
    path: '/users',
    routes: [{ path: '/users/:userId', action: actionMock }],
  })
  return { user, action: actionMock }
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Delete Zoe Agent' }))
  return screen.getByRole('alertdialog', { name: 'Delete user' })
}

/** The request and params the action got on its first call. */
function firstCall(action: ReturnType<typeof vi.fn>) {
  const [args] = action.mock.calls[0] as unknown as [
    { request: Request; params: { userId: string } },
  ]
  return args
}

describe('DeleteUserDialog', () => {
  test('the trash button is named after the user and asks to confirm', async () => {
    const { user } = renderDialog()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    const dialog = await openDialog(user)

    expect(dialog).toHaveTextContent('Delete Zoe Agent (zoe@example.com)?')
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeEnabled()
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeInTheDocument()
  })

  test('Cancel closes the dialog without deleting', async () => {
    const { user, action } = renderDialog()
    await openDialog(user)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('Delete sends DELETE for this user, then closes', async () => {
    const { user, action } = renderDialog()
    await openDialog(user)

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    expect(action).toHaveBeenCalledTimes(1)
    const { request, params } = firstCall(action)
    expect(request.method).toBe('DELETE')
    expect(params.userId).toBe('user-agent')
  })

  test('shows progress and blocks a second click while deleting', async () => {
    let finish: (data: UserActionData) => void = () => {}
    const { user, action } = renderDialog(
      () => new Promise((resolve) => (finish = resolve)),
    )
    await openDialog(user)

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    // The spinner (aria-label "Loading") is part of the button's name.
    const button = await screen.findByRole('button', { name: /Deleting…/ })
    expect(button).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await user.click(button)
    expect(action).toHaveBeenCalledTimes(1)

    finish({ ok: true })
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
  })

  test('stays open and shows the error when deleting fails', async () => {
    const { user } = renderDialog(async () => ({
      ok: false,
      error: 'The admin cannot be deleted.',
    }))
    await openDialog(user)

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(
      await screen.findByText('The admin cannot be deleted.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Could not delete the user')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  test('a reopened dialog no longer shows an old error', async () => {
    const { user } = renderDialog(async () => ({
      ok: false,
      error: 'User not found.',
    }))
    await openDialog(user)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await screen.findByText('User not found.')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await openDialog(user)

    expect(screen.queryByText('User not found.')).not.toBeInTheDocument()
  })
})
