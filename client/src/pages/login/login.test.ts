import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { queryClient } from '@/helpers/query-client'
import { loginAction, loginLoader } from './login'

// Better Auth's client is a proxy that vi.spyOn can't wrap: mock the module.
const { getSessionMock, signInMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  signInMock: vi.fn(),
}))
vi.mock('@/helpers/auth-client', () => ({
  authClient: { getSession: getSessionMock, signIn: { email: signInMock } },
}))

afterEach(() => {
  vi.restoreAllMocks()
  getSessionMock.mockReset()
  signInMock.mockReset()
})

const signedIn = { data: { user: { id: 'user-me' }, session: {} }, error: null }
const signedOut = { data: null, error: null }

/** Runs `fn` and returns what it returned or threw. */
async function outcome(fn: () => Promise<unknown>) {
  return fn().catch((thrown: unknown) => thrown)
}

function location(result: unknown) {
  expect(result).toBeInstanceOf(Response)
  return (result as Response).headers.get('Location')
}

describe('loginLoader', () => {
  function load(url: string) {
    return outcome(() =>
      loginLoader({
        request: new Request(`http://localhost${url}`),
      } as unknown as LoaderFunctionArgs),
    )
  }

  test('signed out: shows the login page', async () => {
    getSessionMock.mockResolvedValue(signedOut)
    expect(await load('/login')).toBeNull()
  })

  test('signed in: sends the user home', async () => {
    getSessionMock.mockResolvedValue(signedIn)
    expect(location(await load('/login'))).toBe('/')
  })

  test('signed in: sends the user to redirectTo', async () => {
    getSessionMock.mockResolvedValue(signedIn)
    expect(location(await load('/login?redirectTo=%2Fusers'))).toBe('/users')
  })

  test('signed in: an off-site redirectTo goes home', async () => {
    getSessionMock.mockResolvedValue(signedIn)
    const url = `/login?redirectTo=${encodeURIComponent('//evil.example/')}`
    expect(location(await load(url))).toBe('/')
  })
})

describe('loginAction', () => {
  function submit(fields: Record<string, string>) {
    const body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    return outcome(() =>
      loginAction({
        request: new Request('http://localhost/login', {
          method: 'POST',
          body,
        }),
      } as unknown as ActionFunctionArgs),
    )
  }

  const credentials = { email: 'bo@example.com', password: 'a-password' }

  test('signs in, clears the cache and goes to redirectTo', async () => {
    signInMock.mockResolvedValue({ data: {}, error: null })
    const clear = vi.spyOn(queryClient, 'clear')

    const result = await submit({ ...credentials, redirectTo: '/users?x=1' })

    expect(signInMock).toHaveBeenCalledWith(credentials)
    expect(clear).toHaveBeenCalled()
    expect(location(result)).toBe('/users?x=1')
  })

  test('an off-site redirectTo goes home after signing in', async () => {
    signInMock.mockResolvedValue({ data: {}, error: null })
    const result = await submit({
      ...credentials,
      redirectTo: '//evil.example',
    })
    expect(location(result)).toBe('/')
  })

  test('a 401 (wrong password or unknown email) says "Invalid email or password."', async () => {
    signInMock.mockResolvedValue({
      data: null,
      error: { status: 401, message: 'Invalid email or password' },
    })
    const clear = vi.spyOn(queryClient, 'clear')

    expect(await submit(credentials)).toEqual({
      error: 'Invalid email or password.',
    })
    expect(clear).not.toHaveBeenCalled()
  })

  test("other errors show the server's message, or a fallback", async () => {
    signInMock.mockResolvedValueOnce({
      data: null,
      error: { status: 429, message: 'Too many requests.' },
    })
    expect(await submit(credentials)).toEqual({ error: 'Too many requests.' })

    signInMock.mockResolvedValueOnce({ data: null, error: { status: 500 } })
    expect(await submit(credentials)).toEqual({
      error: 'Could not sign in. Please try again.',
    })
  })

  test('refuses invalid input without calling the API', async () => {
    expect(await submit({ email: 'not-an-email', password: '' })).toEqual({
      error: 'Enter a valid email address and password.',
    })
    expect(signInMock).not.toHaveBeenCalled()
  })
})
