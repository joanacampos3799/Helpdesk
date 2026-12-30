import { afterEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { Role } from '@helpdesk/shared'
import { routes } from './routes'

// The app's real route table, with Better Auth's client mocked (it is a proxy
// that vi.spyOn can't wrap). Only routes without data loaders are opened here,
// so nothing calls the API.
const { getSessionMock, signOutMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  signOutMock: vi.fn(),
}))
vi.mock('@/helpers/auth-client', () => ({
  authClient: { getSession: getSessionMock, signOut: signOutMock },
}))

afterEach(() => {
  getSessionMock.mockReset()
  signOutMock.mockReset()
})

const agent = {
  id: 'user-bo',
  name: 'Bo Agent',
  email: 'bo@example.com',
  role: Role.Agent,
}

function signedIn() {
  getSessionMock.mockResolvedValue({
    data: { user: agent, session: {} },
    error: null,
  })
}

function signedOut() {
  getSessionMock.mockResolvedValue({ data: null, error: null })
}

function open(url: string) {
  const router = createMemoryRouter(routes, { initialEntries: [url] })
  render(<RouterProvider router={router} />)
  return router
}

describe('routes', () => {
  test('signed in, an unknown route goes to the home page', async () => {
    signedIn()
    const router = open('/no-such-page')
    expect(
      await screen.findByRole('heading', { name: 'Welcome, Bo Agent' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
  })

  test('signed out, an unknown route goes to /login', async () => {
    signedOut()
    const router = open('/no-such-page')
    expect(await screen.findByText('Sign in to Helpdesk')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('')
  })

  test('GET /logout goes home without signing out', async () => {
    signedIn()
    const router = open('/logout')
    expect(
      await screen.findByRole('heading', { name: 'Welcome, Bo Agent' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(signOutMock).not.toHaveBeenCalled()
  })

  test('signed out, GET /logout goes to /login', async () => {
    signedOut()
    const router = open('/logout')
    expect(await screen.findByText('Sign in to Helpdesk')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })
})
