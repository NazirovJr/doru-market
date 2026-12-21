import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

/**
 * Auth-store (DTJ-166) — портировано из `apps/web/src/shared/api/auth-store.ts` (EP-01, DTJ-028,
 * SRS-API-035): тот же контракт `/auth/otp/*` и `/auth/refresh`, тот же компромисс хранения.
 * TODO(EP-18): вынести в общий пакет, когда появится shared auth-слой для всех фронтендов
 * (см. DTJ-166 «Риски» — переиспользование зависит от готовности `packages/ui`/shared auth к
 * волне 4; локальная копия с TODO на дедупликацию явно разрешена тикетом).
 *
 * Хранит:
 *   - `accessToken` — ТОЛЬКО в памяти (НЕ персистируется).
 *   - `user` — `{ id, role, tenantId, phoneNumber, fullName } | null`; `role` — источник истины
 *     для `shared/auth/auth-guard.tsx` (критерий приёмки 4 DTJ-166: `customer`/`courier`
 *     отклоняются несмотря на технически успешный OTP-verify). Сохраняется в `localStorage` как
 *     признак «в этом браузере был вход».
 *
 * Refresh-токена здесь нет: он в HttpOnly-cookie, недоступной скриптам страницы.
 *
 * Ключ хранилища СВОЙ (`dorutj.pharmacy.auth`, не `dorutj.auth` из apps/web) — намеренно, на
 * случай совместного origin при локальной разработке/будущем path-based деплое (см. DTJ-166
 * «Технический контекст» про расхождение неймспейса маршрутов): сессии разных кабинетов не
 * обязаны делить один и тот же ключ `localStorage`.
 */

const SESSION_STORAGE_KEY = 'dorutj.pharmacy.auth'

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
