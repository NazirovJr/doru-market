import { describe, expect, it, beforeEach, vi } from 'vitest'
import { useAuthStore } from './auth-store'

/**
 * Тест для `auth-store` (EP-01, DTJ-028).
 *
 * Покрывает (тикет DTJ-028 «Тест-план»):
 *   - `setSession` кладёт access+user в стор.
 *   - `clear` очищает все поля.
 *   - в `localStorage` попадает только `user`, токенов там нет.
 *
 * `zustand/persist` использует async-storage-helper; наш `setItem/getItem` —
 * глобальный `window.localStorage` (jsdom). Проверяется содержимое
 * `localStorage` напрямую.
 */

const STORAGE_KEY = 'dorutj.auth'

const TEST_USER = {
  id: 'user-1',
  role: 'customer' as const,
  tenantId: 'neutral',
  phoneNumber: '+992917123456',
  fullName: 'Test',
}

describe('auth-store (DTJ-028)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useAuthStore.setState({ accessToken: null, user: null })
  })

  it('1. начальное состояние: всё null', () => {
    const s = useAuthStore.getState()
    expect(s.accessToken).toBeNull()
    expect(s.user).toBeNull()
  })

  it('2. setSession кладёт access+user', () => {
    useAuthStore.getState().setSession({
      accessToken: 'access-1',
      user: TEST_USER,
    })
    const s = useAuthStore.getState()
    expect(s.accessToken).toBe('access-1')
    expect(s.user).toEqual(TEST_USER)
  })

  it('3. clear очищает все поля (включая сохранённого user)', async () => {
    useAuthStore.getState().setSession({
      accessToken: 'access-1',
      user: TEST_USER,
    })
    // zustand/persist пишет асинхронно — ждём один микротаск.
    await new Promise((resolve) => setTimeout(resolve, 0))
    useAuthStore.getState().clear()
    const s = useAuthStore.getState()
    expect(s.accessToken).toBeNull()
    expect(s.user).toBeNull()
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed = JSON.parse(raw) as { state?: { user?: unknown } }
      expect(parsed.state?.user ?? null).toBeNull()
    }
  })

  it('4. setAccessToken обновляет только accessToken (user не трогает)', () => {
    useAuthStore.getState().setSession({
      accessToken: 'old',
      user: TEST_USER,
    })
    useAuthStore.getState().setAccessToken('new')
    const s = useAuthStore.getState()
    expect(s.accessToken).toBe('new')
    expect(s.user).toEqual(TEST_USER)
  })

  it('5. в localStorage сохраняется только user: ни access-, ни refresh-токена там нет', () => {
    useAuthStore.getState().setSession({ accessToken: 'access-secret', user: TEST_USER })

    const raw = window.localStorage.getItem(STORAGE_KEY) ?? ''
    expect(JSON.parse(raw)).toMatchObject({ state: { user: TEST_USER } })
    expect(raw).not.toContain('Token')
  })

  it('6. refresh-токен прошлой версии не читается и стирается при загрузке приложения', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { refreshToken: 'legacy-secret', accessToken: 'injected', user: TEST_USER },
        version: 0,
      }),
    )
    vi.resetModules()
    const fresh = (await import('./auth-store')).useAuthStore

    expect(fresh.getState()).toMatchObject({ accessToken: null, user: TEST_USER })
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain('legacy-secret')
  })
})
