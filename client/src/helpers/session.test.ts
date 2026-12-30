import { afterEach, describe, expect, test, vi } from 'vitest'
import type { LoaderFunctionArgs } from 'react-router'
import type { authClient } from '@/helpers/auth-client'
import { getSession, safeRedirectPath, sessionLoader } from './session'

type GetSessionResult = Awaited<ReturnType<typeof authClient.getSession>>

// Better Auth's client is a proxy that vi.spyOn can't wrap: mock the module.
const { getSessionMock } = vi.hoisted(() => ({ getSessionMock: vi.fn() }))
vi.mock('@/helpers/auth-client', () => ({
  authClient: { getSession: getSessionMock },
}))

const session = {
  data: { user: { id: 'user-me' }, session: {} },
  error: null,
} as unknown as GetSessionResult

function stubGetSession(result: GetSessionResult = session) {
  return getSessionMock.mockResolvedValue(result)
}

afterEach(() => {
  getSessionMock.mockReset()
})

describe('getSession', () => {
  test('asks the API once per request, however many loaders ask', async () => {
    const getSessionSpy = stubGetSession()
    const request = new Request('http://localhost/tickets/1')

    const [a, b] = await Promise.all([getSession(request), getSession(request)])

    expect(a).toBe(session.data)
    expect(b).toBe(session.data)
    expect(getSessionSpy).toHaveBeenCalledTimes(1)
  })

  test('asks again for the next navigation (a new request)', async () => {
    const getSessionSpy = stubGetSession()

    await getSession(new Request('http://localhost/tickets/1'))
    await getSession(new Request('http://localhost/tickets/2'))

    expect(getSessionSpy).toHaveBeenCalledTimes(2)
  })

  test('is null when signed out', async () => {
    stubGetSession({ data: null, error: null } as unknown as GetSessionResult)
    expect(await getSession(new Request('http://localhost/'))).toBeNull()
  })

  test('throws when the session cannot be checked', async () => {
    stubGetSession({
      data: null,
      error: { message: 'Server down', status: 500, statusText: '' },
    } as unknown as GetSessionResult)
    await expect(getSession(new Request('http://localhost/'))).rejects.toThrow(
      'Server down',
    )
  })
})

describe('sessionLoader', () => {
  test('signed out: redirects to /login and back to the page', async () => {
    stubGetSession({ data: null, error: null } as unknown as GetSessionResult)
    const request = new Request('http://localhost/tickets/1?x=1')

    const response = await sessionLoader({
      request,
    } as unknown as LoaderFunctionArgs).catch((thrown: unknown) => thrown)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).headers.get('Location')).toBe(
      `/login?redirectTo=${encodeURIComponent('/tickets/1?x=1')}`,
    )
  })

  test('shares the session check with a child loader of the same request', async () => {
    const getSessionSpy = stubGetSession()
    const request = new Request('http://localhost/tickets/1')

    const [data] = await Promise.all([
      sessionLoader({ request } as unknown as LoaderFunctionArgs),
      getSession(request),
    ])

    expect(data).toBe(session.data)
    expect(getSessionSpy).toHaveBeenCalledTimes(1)
  })

  test('signed out on the home page: redirects to /login without redirectTo', async () => {
    stubGetSession({ data: null, error: null } as unknown as GetSessionResult)
    const response = await sessionLoader({
      request: new Request('http://localhost/'),
    } as unknown as LoaderFunctionArgs).catch((thrown: unknown) => thrown)
    expect((response as Response).headers.get('Location')).toBe('/login')
  })
})

describe('safeRedirectPath', () => {
  test('keeps a same-site path with its query string', () => {
    expect(safeRedirectPath('/users')).toBe('/users')
    expect(safeRedirectPath('/users?x=1')).toBe('/users?x=1')
  })

  test.each([
    '//evil.example',
    'https://evil.example',
    '/\\evil.example',
    'javascript:alert(document.domain)',
    'users',
    '',
  ])('sends %s to the home page', (value) => {
    expect(safeRedirectPath(value)).toBe('/')
  })

  test('sends a missing value or a file to the home page', () => {
    expect(safeRedirectPath(null)).toBe('/')
    expect(safeRedirectPath(new File([], '/users'))).toBe('/')
  })
})
