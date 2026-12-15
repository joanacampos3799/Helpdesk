import { describe, expect, test } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunction } from 'react-router'
import type { CreateUserActionData } from '@/routes/users'
import { renderWithQuery } from '@/test/render'
import { CreateUserDialog } from './CreateUserDialog'

// The form's own behaviour (validation, submitted values, errors) is tested
// in CreateUserForm.test.tsx; these tests cover the dialog around it.

/** The dialog on /users, whose action is `action` (default: always succeeds). */
function renderDialog(
  action: ActionFunction = async (): Promise<CreateUserActionData> => ({
    ok: true,
  }),
) {
  const user = userEvent.setup()
  renderWithQuery(CreateUserDialog, { path: '/users', action })
  return { user }
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Create user' }))
  return screen.getByRole('dialog', { name: 'Create user' })
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Name'), 'New Agent')
  await user.type(screen.getByLabelText('Email'), 'new-agent@example.com')
  await user.type(screen.getByLabelText('Password'), 'a-new-password')
}

describe('CreateUserDialog', () => {
  test('the button opens the form', async () => {
    const { user } = renderDialog()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await openDialog(user)

    expect(screen.getByLabelText('Name')).toBeInTheDocument()
  })

  test('closes when the user is created', async () => {
    const { user } = renderDialog()
    await openDialog(user)

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Create user' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  test('stays open when creating fails', async () => {
    const { user } = renderDialog(async (): Promise<CreateUserActionData> => ({
      ok: false,
      error: 'A user with this email already exists.',
    }))
    await openDialog(user)

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Create user' }))

    await screen.findByText('A user with this email already exists.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  test('Cancel closes the dialog, and it reopens empty', async () => {
    const { user } = renderDialog()
    await openDialog(user)
    await user.type(screen.getByLabelText('Name'), 'Half typed')

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await openDialog(user)
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })
})
