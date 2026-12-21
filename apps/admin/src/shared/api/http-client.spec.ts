import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/auth/auth-store'
import { httpRequest, HttpError, httpGetJson, httpPostJson, logout, restoreSession } from './http-client'

const API_BASE_URL = 'http://localhost:3000'
const REFRESH_URL = `${API_BASE_URL}/api/v1/auth/refresh`

const STORED_USER = { id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: null }

function okResponse(): Response {
  return new Response(JSON.stringify({ ok: true }), { status: 200 })
}

function tokenExpiredResponse(): Response {
  return new Response(JSON.stringify({ error: { code: 'TOKEN_EXPIRED' } }), { status: 401 })
}

const originalLocation = window.location

function stubLocationAssign(): ReturnType<typeof vi.fn> {
  const assign = vi.fn()
  Object.defineProperty(window, 'location', { writable: true, configurable: true, value: { assign } })
  return assign
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ accessToken: null, user: null })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  Object.defineProperty(window, 'location', { writable: true, configurable: true, value: originalLocation })
  localStorage.clear()
})

describe('httpRequest — обновление сессии до первого запроса', () => {
  it('только сохранённый профиль: refresh уходит первым, запрос с новым Bearer, параллельные запросы делят один refresh', async () => {
    useAuthStore.setState({ accessToken: null, user: STORED_USER })
    const fetchMock = vi.fn((input: string, _init?: RequestInit) =>
      input === REFRESH_URL
        ? new Response(JSON.stringify({ accessToken: 'a2' }), { status: 200 })
        : okResponse(),
    )
    vi.stubGlobal('fetch', fetchMock)

    await Promise.all([httpRequest('/one'), httpRequest('/two')])

    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls[0]).toBe(REFRESH_URL)
    expect(urls.filter((u) => u === REFRESH_URL)).toHaveLength(1)
    const dataCalls = fetchMock.mock.calls.filter(([url]) => url !== REFRESH_URL) as [string, RequestInit][]
    expect(dataCalls).toHaveLength(2)
    for (const [, init] of dataCalls) {
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer a2')
    }
  })

  it('запросы к /api/v1/auth/* не вызывают предварительный refresh', async () => {
    useAuthStore.setState({ accessToken: null, user: STORED_USER })
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => okResponse())
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/api/v1/auth/otp/request', { method: 'POST' })

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('httpRequest — X-Tenant-Slug', () => {
  it('с VITE_TENANT_SLUG добавляет заголовок X-Tenant-Slug', async () => {
    vi.stubEnv('VITE_TENANT_SLUG', 'sifat')
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => okResponse())
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/whoami')

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(new Headers(init.headers).get('x-tenant-slug')).toBe('sifat')
  })

  it('без VITE_TENANT_SLUG заголовка нет (в т.ч. для super_admin)', async () => {
    vi.stubEnv('VITE_TENANT_SLUG', '')
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => okResponse())
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/whoami')

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(new Headers(init.headers).has('x-tenant-slug')).toBe(false)
  })

  it('запрос refresh тоже несёт X-Tenant-Slug', async () => {
    vi.stubEnv('VITE_TENANT_SLUG', 'sifat')
    useAuthStore.setState({ accessToken: null, user: null })
    const fetchMock = vi.fn((input: string, _init?: RequestInit) =>
      input === REFRESH_URL
        ? new Response(JSON.stringify({ accessToken: 'a2' }), { status: 200 })
        : tokenExpiredResponse(),
    )
    vi.stubGlobal('fetch', fetchMock)
    stubLocationAssign()

    await httpRequest('/whoami').catch(() => undefined)

    const refreshCall = fetchMock.mock.calls.find(([url]) => url === REFRESH_URL)
    expect(refreshCall).toBeDefined()
    expect(new Headers((refreshCall as [string, RequestInit])[1].headers).get('x-tenant-slug')).toBe('sifat')
  })
})

describe('httpRequest', () => {
  it('добавляет Authorization при наличии токена в authStore', async () => {
    useAuthStore.getState().setAccessToken('existing-token')
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => okResponse())
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/whoami')

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer existing-token')
  })

  it('не добавляет Authorization, когда токена нет', async () => {
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => okResponse())
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/whoami')

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(new Headers(init.headers).has('authorization')).toBe(false)
  })

  it('на 401 TOKEN_EXPIRED вызывает refresh ровно один раз и повторяет запрос с новым токеном', async () => {
    let refreshCalls = 0
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input === REFRESH_URL) {
        refreshCalls += 1
        return new Response(JSON.stringify({ accessToken: 'refreshed-token' }), { status: 200 })
      }
      const isRefreshed = new Headers(init?.headers).get('authorization') === 'Bearer refreshed-token'
      return isRefreshed ? okResponse() : tokenExpiredResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await httpRequest('/protected')

    expect(refreshCalls).toBe(1)
    expect(response.status).toBe(200)
    expect(useAuthStore.getState().accessToken).toBe('refreshed-token')
  })

  it('критерий приёмки 3: не зацикливается — повторный 401 после refresh не вызывает refresh снова', async () => {
    let refreshCalls = 0
    const fetchMock = vi.fn((input: string) => {
      if (input === REFRESH_URL) {
        refreshCalls += 1
        return new Response(JSON.stringify({ accessToken: 'refreshed-token' }), { status: 200 })
      }
      return tokenExpiredResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await httpRequest('/still-protected')

    expect(refreshCalls).toBe(1)
    expect(response.status).toBe(401)
  })

  it('критерий приёмки 3: повторный 401 после успешного refresh редиректит на /login', async () => {
    const assignSpy = stubLocationAssign()
    const fetchMock = vi.fn((input: string) => {
      if (input === REFRESH_URL) {
        return new Response(JSON.stringify({ accessToken: 'refreshed-token' }), { status: 200 })
      }
      return tokenExpiredResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/still-protected')

    expect(assignSpy).toHaveBeenCalledExactlyOnceWith('/login')
  })

  it('критерий приёмки 3: неуспешный refresh редиректит на /login, очищает сессию', async () => {
    useAuthStore.getState().setSession({
      accessToken: 'stale-token',
      user: { id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: null },
    })
    const assignSpy = stubLocationAssign()
    const fetchMock = vi.fn((input: string) => {
      if (input === REFRESH_URL) {
        return new Response(JSON.stringify({ error: { code: 'REFRESH_TOKEN_INVALID' } }), { status: 401 })
      }
      return tokenExpiredResponse()
    })
    vi.stubGlobal('fetch', fetchMock)

    await httpRequest('/protected')

    expect(assignSpy).toHaveBeenCalledExactlyOnceWith('/login')
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('после перезагрузки (есть профиль, нет accessToken) 401 UNAUTHENTICATED лечится refresh-ом и повтором', async () => {
    useAuthStore.setState({
      user: { id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: null },
    })
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input === REFRESH_URL) {
        return new Response(JSON.stringify({ accessToken: 'refreshed-token' }), { status: 200 })
      }
      const isRefreshed = new Headers(init?.headers).get('authorization') === 'Bearer refreshed-token'
      return isRefreshed
        ? okResponse()
        : new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await httpRequest('/protected')

    expect(response.status).toBe(200)
    expect(useAuthStore.getState().accessToken).toBe('refreshed-token')
  })

  it('401 с другим кодом (не TOKEN_EXPIRED) — не вызывает refresh и не редиректит', async () => {
    const assignSpy = stubLocationAssign()
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), { status: 401 }),
        ),
      ),
    )

    const response = await httpRequest('/protected')

    expect(response.status).toBe(401)
    expect(assignSpy).not.toHaveBeenCalled()
  })
})

describe('httpGetJson / httpPostJson (envelope, DTJ-283, без изменений)', () => {
  it('httpGetJson распаковывает data из конверта', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ data: [{ id: '1' }] }), { status: 200 }))),
    )

    const result = await httpGetJson<readonly { id: string }[]>('/api/v1/admin/tenants')

    expect(result).toEqual([{ id: '1' }])
  })

  it('ошибка конверта бросает HttpError с кодом и статусом', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 })),
      ),
    )

    await expect(httpPostJson('/api/v1/admin/tenants', {})).rejects.toBeInstanceOf(HttpError)
  })
})

describe('refresh-токен в HttpOnly-cookie', () => {
  it('restoreSession обновляет сессию по cookie и называет приложение', async () => {
    useAuthStore.setState({ user: STORED_USER })
    const fetchMock = vi.fn(
      (_input: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ data: { accessToken: 'a2', user: STORED_USER } }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await restoreSession()

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe(REFRESH_URL)
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: '{}' })
    expect(new Headers(init?.headers).get('x-auth-client')).toBe('admin')
    expect(useAuthStore.getState().accessToken).toBe('a2')
  })

  it('restoreSession у гостя сеть не трогает', async () => {
    const fetchMock = vi.fn(() => okResponse())
    vi.stubGlobal('fetch', fetchMock)

    await restoreSession()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('logout очищает стор и отзывает сессию на сервере', async () => {
    useAuthStore.setState({ accessToken: 'a', user: STORED_USER })
    const fetchMock = vi.fn((_input: string, _init?: RequestInit) => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    logout()

    expect(useAuthStore.getState().user).toBeNull()
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_BASE_URL}/api/v1/auth/browser/logout`)
    })
  })
})
