import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore, type AuthUser } from './auth-store'

const USER: AuthUser = { id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: 'Admin' }

/** Всё, что сейчас лежит в localStorage, одной строкой. */
function storedText(): string {
  return Array.from({ length: localStorage.length }, (_, i) =>
    localStorage.getItem(localStorage.key(i) ?? ''),
  ).join('\n')
}

beforeEach(() => {
  localStorage.clear()
  useAuthStore.setState({ accessToken: null, user: null })
})

afterEach(() => {
  localStorage.clear()
})

describe('useAuthStore', () => {
  it('setSession: access-токен в памяти, в localStorage только профиль', () => {
    useAuthStore.getState().setSession({ accessToken: 'tok-secret', user: USER })

    expect(useAuthStore.getState()).toMatchObject({ accessToken: 'tok-secret', user: USER })
    expect(storedText()).not.toContain('tok-secret')
    expect(JSON.parse(localStorage.getItem('dorutj.admin.auth') ?? '{}')).toEqual({ user: USER })
  })

  it('setAccessToken обновляет стор и не пишет токен в localStorage', () => {
    useAuthStore.getState().setAccessToken('new-tok')

    expect(useAuthStore.getState().accessToken).toBe('new-tok')
    expect(storedText()).not.toContain('new-tok')
  })

  it('clear очищает стор и сохранённый профиль', () => {
    useAuthStore.getState().setSession({ accessToken: 'tok', user: USER })
    useAuthStore.getState().clear()

    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, user: null })
    expect(JSON.parse(localStorage.getItem('dorutj.admin.auth') ?? '{}')).toEqual({ user: null })
  })

  it('токены прошлой версии не читаются и стираются при загрузке приложения', async () => {
    localStorage.setItem('dorutj.admin.access_token', 'legacy-access')
    localStorage.setItem('dorutj.admin.auth', JSON.stringify({ refreshToken: 'legacy-refresh', user: USER }))
    vi.resetModules()
    const fresh = (await import('./auth-store')).useAuthStore

    expect(fresh.getState()).toMatchObject({ accessToken: null, user: USER })
    expect(storedText()).not.toContain('legacy')
  })

  it('setState (тестовый хелпер) подменяет data-срез напрямую', () => {
    useAuthStore.setState({ accessToken: 'direct', user: USER })

    expect(useAuthStore.getState().accessToken).toBe('direct')
    expect(useAuthStore.getState().user).toEqual(USER)
  })
})
