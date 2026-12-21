import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

/**
 * Auth-store (EP-01, DTJ-028, SRS-UX-002, SRS-UX-014, SRS-API-035).
 *
 * Заменяет пустой стор из DTJ-003. Хранит:
 *   - `accessToken` — ТОЛЬКО в памяти (НЕ персистируется).
 *   - `user` — `{ id, role, phoneNumber, fullName } | null` для UI
 *     (имя в шапке, `intent`-редирект после login). ВАЖНО: `phoneNumber`
 *     для Telegram-юзеров = `null` (DTJ-027). Сохраняется в `localStorage` и служит
 *     признаком «в этом браузере был вход»: по нему `restoreSession()`
 *     (`http-client.ts`, вызывается из `app/main.tsx` до первого рендера) делает
 *     `POST /api/v1/auth/refresh`.
 *
 * Refresh-токена здесь нет: он живёт в HttpOnly-cookie, которую ставит API, и скриптам
 * страницы (в том числе внедрённым через XSS) недоступен.
 *   - `setSession(...)` — единая точка обновления после login/refresh.
 *   - `clear()` — забыть сессию локально; полный выход — `logout()` в `http-client.ts`.
 *
 * Персистентность реализована через `zustand/persist` — Zustand сам
 * сериализует в `localStorage` и восстанавливает при загрузке модуля.
 * `partialize` оставляет только `user`.
 */

const SESSION_STORAGE_KEY = 'dorutj.auth'

export interface AuthUser {
  readonly id: string
  readonly role: string
  readonly tenantId: string | null
  readonly phoneNumber: string | null
  readonly fullName: string | null
}

export interface AuthSession {
  readonly accessToken: string
  readonly user: AuthUser
}

export interface AuthState {
  readonly accessToken: string | null
  readonly user: AuthUser | null
  readonly setSession: (session: AuthSession) => void
  readonly setAccessToken: (accessToken: string | null) => void
  readonly clear: () => void
}

interface PersistedAuthSlice {
  readonly user: AuthUser | null
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      setSession: (session): void => {
        set({ accessToken: session.accessToken, user: session.user })
      },
      setAccessToken: (accessToken): void => {
        set({ accessToken })
      },
      clear: (): void => {
        set({ accessToken: null, user: null })
      },
    }),
    {
      name: SESSION_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedAuthSlice => ({ user: state.user }),
      // Из хранилища берём только профиль: токен, оставшийся там от прошлых версий, не читаем.
      merge: (persisted, current) => ({
        ...current,
        user: (persisted as Partial<PersistedAuthSlice> | undefined)?.user ?? null,
      }),
    },
  ),
)

// Перезаписываем хранилище сразу, а не при следующем входе: стирает refresh-токен прошлых версий.
useAuthStore.setState({})
