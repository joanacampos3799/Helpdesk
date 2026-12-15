import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PASSWORD_MAX_LENGTH } from '@helpdesk/shared'
import type { CreateUserActionData } from '@/routes/users'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { renderWithQuery } from '@/test/render'
import { CreateUserForm } from './CreateUserForm'

type Action = () => Promise<CreateUserActionData>

/**
 * The form on /users, in an open dialog (its Cancel button and footer need
 * one), with `action` as the route's action and `onCreated` as a mock.
 */
function renderForm(action: Action = async () => ({ ok: true })) {
  const user = userEvent.setup()
  const onCreated = vi.fn()
  const actionMock = vi.fn(action)
  function FormInDialog() {
    return (
      <Dialog open>
        <DialogContent>
          <DialogTitle>Create user</DialogTitle>
          <CreateUserForm onCreated={onCreated} />
        </DialogContent>
      </Dialog>
    )
  }
  renderWithQuery(FormInDialog, { path: '/users', action: actionMock })
  return { user, onCreated, action: actionMock }
}

async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  {
    name = 'New Agent',
    email = 'new-agent@example.com',
    password = 'a-new-password',
  } = {},
) {
  if (name) await user.type(screen.getByLabelText('Name'), name)
  if (email) await user.type(screen.getByLabelText('Email'), email)
  if (password) await user.type(screen.getByLabelText('Password'), password)
}

function submitButton() {
  return screen.getByRole('button', { name: /create user|creating/i })
}

/** The fields the action received, as an object. */
async function submittedFields(action: ReturnType<typeof vi.fn>) {
  const { request } = action.mock.calls[0]![0] as { request: Request }
  return Object.fromEntries(await request.formData())
}

describe('CreateUserForm', () => {
  test('shows empty name, email and password fields', () => {
    renderForm()

    expect(screen.getByLabelText('Name')).toHaveValue('')
    expect(screen.getByLabelText('Email')).toHaveValue('')
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Password')).toHaveValue('')
    expect(screen.getByLabelText('Password')).toHaveAttribute(
      'type',
      'password',
    )
    expect(submitButton()).toHaveTextContent('Create user')
    expect(submitButton()).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  test('an empty form shows an error for every field', async () => {
    const { user, action } = renderForm()

    await user.click(submitButton())

    expect(
      await screen.findByText('Name must be at least 3 characters.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(
      screen.getByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('a name needs at least 3 characters, not counting spaces', async () => {
    const { user, action } = renderForm()

    await fillForm(user, { name: '  Al  ' })
    await user.click(submitButton())

    expect(
      await screen.findByText('Name must be at least 3 characters.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.getByLabelText('Email')).toHaveAttribute(
      'aria-invalid',
      'false',
    )
    expect(action).not.toHaveBeenCalled()
  })

  test('a name of exactly 3 characters is accepted', async () => {
    const { user, action } = renderForm()

    await fillForm(user, { name: 'Ana' })
    await user.click(submitButton())

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
    expect(
      screen.queryByText('Name must be at least 3 characters.'),
    ).not.toBeInTheDocument()
  })

  test('the email must be a valid address', async () => {
    const { user, action } = renderForm()

    await fillForm(user, { email: 'not-an-email' })
    await user.click(submitButton())

    expect(
      await screen.findByText('Enter a valid email address.'),
    ).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('a password needs at least 8 characters', async () => {
    const { user, action } = renderForm()

    await fillForm(user, { password: '1234567' })
    await user.click(submitButton())

    expect(
      await screen.findByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('a password of exactly 8 characters is accepted', async () => {
    const { user, action } = renderForm()

    await fillForm(user, { password: '12345678' })
    await user.click(submitButton())

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
  })

  test(`a password may have at most ${PASSWORD_MAX_LENGTH} characters`, async () => {
    const { user, action } = renderForm()

    await fillForm(user, { password: 'a'.repeat(PASSWORD_MAX_LENGTH + 1) })
    await user.click(submitButton())

    expect(
      await screen.findByText(
        `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`,
      ),
    ).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
  })

  test('an error goes away once the field is fixed and resubmitted', async () => {
    const { user, action } = renderForm()

    await fillForm(user, { name: 'Al' })
    await user.click(submitButton())
    await screen.findByText('Name must be at least 3 characters.')

    await user.type(screen.getByLabelText('Name'), 'ice')
    await user.click(submitButton())

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
    expect(
      screen.queryByText('Name must be at least 3 characters.'),
    ).not.toBeInTheDocument()
  })

  test('submits the values, with the name trimmed, and calls onCreated', async () => {
    const { user, action, onCreated } = renderForm()

    await fillForm(user, { name: '  New Agent  ' })
    await user.click(submitButton())

    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(action).toHaveBeenCalledTimes(1)
    expect(await submittedFields(action)).toEqual({
      name: 'New Agent',
      email: 'new-agent@example.com',
      password: 'a-new-password',
    })
  })

  test('disables the button and shows progress while submitting', async () => {
    let finish: (data: CreateUserActionData) => void = () => {}
    const { user } = renderForm(
      () => new Promise((resolve) => (finish = resolve)),
    )

    await fillForm(user)
    await user.click(submitButton())

    await waitFor(() => expect(submitButton()).toHaveTextContent('Creating…'))
    expect(submitButton()).toBeDisabled()

    finish({ ok: false, error: 'Something went wrong.' })
    await waitFor(() => expect(submitButton()).toHaveTextContent('Create user'))
    expect(submitButton()).toBeEnabled()
  })

  test('shows the error from the action and does not call onCreated', async () => {
    const { user, onCreated } = renderForm(async () => ({
      ok: false,
      error: 'A user with this email already exists.',
    }))

    await fillForm(user)
    await user.click(submitButton())

    expect(
      await screen.findByText('A user with this email already exists.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Could not create the user')).toBeInTheDocument()
    expect(onCreated).not.toHaveBeenCalled()
    // The values stay, so they can be corrected.
    expect(screen.getByLabelText('Email')).toHaveValue('new-agent@example.com')
  })
})
