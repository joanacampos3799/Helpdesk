import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActionFunctionArgs } from 'react-router'
import { renderWithQuery } from '@/test/render'
import type { LoginActionData } from './login'
import { LoginPage } from './LoginPage'

const EMAIL_ERROR = 'Enter a valid email address.'
const PASSWORD_ERROR = 'Enter your password.'

/**
 * LoginPage at `url` with a stand-in for loginAction that records what it
 * was sent and answers `result`.
 */
function renderLoginPage({
  url = '/login',
  result = { error: '' },
}: { url?: string; result?: LoginActionData } = {}) {
  const sent: Record<string, unknown>[] = []
  const action = vi.fn(async ({ request }: ActionFunctionArgs) => {
    sent.push(Object.fromEntries(await request.formData()))
    return result
  })
  renderWithQuery(LoginPage, { path: '/login', url, action })
  return { action, sent }
}

function emailInput() {
  return screen.getByLabelText('Email')
}

function passwordInput() {
  return screen.getByLabelText('Password')
}

function signInButton() {
  return screen.getByRole('button', { name: 'Sign in' })
}

describe('LoginPage', () => {
  test('shows the sign-in card with email, password and a Sign in button', () => {
    renderLoginPage()
    expect(screen.getByText('Sign in to Helpdesk')).toBeInTheDocument()
    expect(
      screen.getByText('Use the email and password your admin gave you.'),
    ).toBeInTheDocument()
    expect(emailInput()).toHaveAttribute('type', 'email')
    expect(passwordInput()).toHaveAttribute('type', 'password')
    expect(signInButton()).toBeEnabled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('an empty form shows both field errors and sends nothing', async () => {
    const events = userEvent.setup()
    const { action } = renderLoginPage()

    await events.click(signInButton())

    expect(await screen.findByText(EMAIL_ERROR)).toBeInTheDocument()
    expect(screen.getByText(PASSWORD_ERROR)).toBeInTheDocument()
    expect(emailInput()).toHaveAttribute('aria-invalid', 'true')
    expect(passwordInput()).toHaveAttribute('aria-invalid', 'true')
    expect(action).not.toHaveBeenCalled()
  })

  test('an email without a domain shows only the email error', async () => {
    const events = userEvent.setup()
    const { action } = renderLoginPage()

    await events.type(emailInput(), 'not-an-email')
    await events.type(passwordInput(), 'whatever')
    await events.click(signInButton())

    expect(await screen.findByText(EMAIL_ERROR)).toBeInTheDocument()
    expect(screen.queryByText(PASSWORD_ERROR)).toBeNull()
    expect(action).not.toHaveBeenCalled()
  })

  test('an empty password shows only the password error', async () => {
    const events = userEvent.setup()
    const { action } = renderLoginPage()

    await events.type(emailInput(), 'someone@example.com')
    await events.click(signInButton())

    expect(await screen.findByText(PASSWORD_ERROR)).toBeInTheDocument()
    expect(screen.queryByText(EMAIL_ERROR)).toBeNull()
    expect(action).not.toHaveBeenCalled()
  })

  test('sends the credentials and the redirectTo from the URL', async () => {
    const events = userEvent.setup()
    const { sent } = renderLoginPage({ url: '/login?redirectTo=%2Fusers' })

    await events.type(emailInput(), 'bo@example.com')
    await events.type(passwordInput(), 'a-password')
    await events.click(signInButton())

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({
      email: 'bo@example.com',
      password: 'a-password',
      redirectTo: '/users',
    })
  })

  test('without redirectTo in the URL, sends the home page', async () => {
    const events = userEvent.setup()
    const { sent } = renderLoginPage()

    await events.type(emailInput(), 'bo@example.com')
    await events.type(passwordInput(), 'a-password')
    await events.click(signInButton())

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ redirectTo: '/' })
  })

  test("shows the action's error", async () => {
    const events = userEvent.setup()
    renderLoginPage({ result: { error: 'Invalid email or password.' } })

    await events.type(emailInput(), 'bo@example.com')
    await events.type(passwordInput(), 'wrong-password')
    await events.click(signInButton())

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not sign in')
    expect(alert).toHaveTextContent('Invalid email or password.')
  })
})
