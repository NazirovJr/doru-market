import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/api/auth-store'
import { httpRequest, logout, restoreSession } from '@/shared/api/http-client'
import { getClientEnv } from '@/shared/config/env'

const refreshUrl = `${getClientEnv().apiBaseUrl}/api/v1/auth/refresh`

const user = { id: 'u1', role: 'customer', tenantId: null, phoneNumber: '+992900000000', fullName: null }

function refreshResponse(): Response {
  return new Response(JSON.stringify({ data: { accessToken: 'fresh-access', user } }), { status: 200 })
}

beforeEach(() => {
  useAuthStore.setState({ accessToken: null, user: null })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('restoreSession', () => {
  it('вход был (сохранён user), accessToken нет — обновляет сессию через /auth/refresh по cookie', async () => {
    useAuthStore.setState({ user })
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => refreshResponse())
    vi.stubGlobal('fetch', fetchMock)

    await restoreSession()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(refreshUrl)
    const init = fetchMock.mock.calls[0]?.[1]
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: '{}' })
    expect(new Headers(init?.headers).get('x-auth-client')).toBe('web')
    expect(useAuthStore.getState()).toMatchObject({ accessToken: 'fresh-access' })
  })

  it('гость (нет user) — сеть не трогает', async () => {
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => refreshResponse())
    vi.stubGlobal('fetch', fetchMock)

    await restoreSession()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refresh отклонён — сессия очищена, гость', async () => {
    useAuthStore.setState({ user })
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () => new Response(JSON.stringify({ error: { code: 'REFRESH_TOKEN_INVALID' } }), { status: 401 }),
      ),
    )

    await restoreSession()

    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, user: null })
  })

  it.each([429, 503])('временный отказ %i — вход не забывается: сессию сервер не отзывал', async (status) => {
    useAuthStore.setState({ user })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Response(JSON.stringify({ error: { code: 'RATE_LIMITED' } }), { status })),
    )

    await restoreSession()

    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, user })
  })

  it('API недоступен — не бросает, признак входа остаётся для следующей попытки', async () => {
    useAuthStore.setState({ user })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('network down'))),
    )

    await expect(restoreSession()).resolves.toBeUndefined()
    expect(useAuthStore.getState().user).toEqual(user)
  })
})

describe('httpRequest без accessToken, но с сохранённым user (после F5)', () => {
  it('сначала обновляет сессию одним refresh на параллельные запросы, затем шлёт запросы с Authorization', async () => {
    useAuthStore.setState({ user })
    const calls: { url: string; auth: string | null }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit) => {
        calls.push({ url: input, auth: new Headers(init?.headers).get('Authorization') })
        return input === refreshUrl ? refreshResponse() : new Response('{"data":{}}', { status: 200 })
      }),
    )

    await Promise.all([httpRequest('/api/v1/a'), httpRequest('/api/v1/b')])

    expect(calls.filter((c) => c.url === refreshUrl)).toHaveLength(1)
    const api = calls.filter((c) => c.url !== refreshUrl)
    expect(api).toHaveLength(2)
    expect(api.every((c) => c.auth === 'Bearer fresh-access')).toBe(true)
  })
})

describe('logout', () => {
  const logoutUrl = `${getClientEnv().apiBaseUrl}/api/v1/auth/browser/logout`

  it('сразу очищает стор и отзывает сессию на сервере по cookie', async () => {
    useAuthStore.setState({ accessToken: 'a', user })
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    logout()

    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, user: null })
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        logoutUrl,
        expect.objectContaining({ method: 'POST', credentials: 'include' }),
      )
    })
  })

  it('refresh, начатый до выхода, не возвращает пользователя в систему', async () => {
    useAuthStore.setState({ user })
    let respond: (response: Response) => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input === refreshUrl
          ? new Promise<Response>((resolve) => {
              respond = resolve
            })
          : Promise.resolve(new Response(null, { status: 204 })),
      ),
    )
    const restoring = restoreSession()
    logout()
    respond(refreshResponse())
    await restoring

    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, user: null })
  })

  it('сети нет — не бросает, интерфейс всё равно гостевой', () => {
    useAuthStore.setState({ accessToken: 'a', user })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('network down'))),
    )

    expect(logout).not.toThrow()
    expect(useAuthStore.getState().user).toBeNull()
  })
})

describe('межвкладочная блокировка', () => {
  it('refresh идёт под Web Lock: вкладки не предъявляют одну cookie одновременно', async () => {
    useAuthStore.setState({ user })
    const request = vi.fn((_name: string, task: () => Promise<boolean>) => task())
    vi.stubGlobal('navigator', { locks: { request } })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => refreshResponse()),
    )

    await restoreSession()

    expect(request).toHaveBeenCalledWith('dorutj.session.web', expect.any(Function))
    expect(useAuthStore.getState().accessToken).toBe('fresh-access')
  })
})
