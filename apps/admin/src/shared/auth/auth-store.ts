import { useSyncExternalStore } from 'react'

// Без zustand (не в package.json apps/admin, files_owned DTJ-434 разрешает добавить в package.json
// только @dorutj/ui) — тот же публичный контракт (getState/setState/selector-хук), что у
// apps/pharmacy/src/shared/api/auth-store.ts, на useSyncExternalStore.
const SESSION_STORAGE_KEY = 'dorutj.admin.auth'
/** Здесь прошлые версии хранили access-токен; ключ только удаляем. */
const LEGACY_ACCESS_TOKEN_KEY = 'dorutj.admin.access_token'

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
  /** Только в памяти. Refresh-токен — в HttpOnly-cookie, скриптам страницы недоступен. */
  readonly accessToken: string | null
  readonly user: AuthUser | null
  readonly setSession: (session: AuthSession) => void
  readonly setAccessToken: (accessToken: string | null) => void
  readonly clear: () => void
}

type AuthData = Pick<AuthState, 'accessToken' | 'user'>

function isAuthUser(value: unknown): value is AuthUser {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as { id?: unknown; role?: unknown }
  return typeof candidate.id === 'string' && typeof candidate.role === 'string'
}

function readPersistedUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (raw === null) {
      return null
    }
    const { user } = JSON.parse(raw) as { user?: unknown }
    return isAuthUser(user) ? user : null
  } catch {
    return null
  }
}

/** Профиль — признак «в этом браузере был вход» для восстановления сессии после перезагрузки. */
function persistUser(user: AuthUser | null): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ user }))
  } catch {
    // best-effort (приватный режим/квота) — сессия остаётся в памяти на текущую вкладку
  }
}

/** Стирает токены, которые в localStorage оставили прошлые версии. */
function dropLegacyTokens(user: AuthUser | null): void {
  persistUser(user)
  try {
    localStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY)
  } catch {
    // best-effort
  }
}

let data: AuthData = { accessToken: null, user: readPersistedUser() }
dropLegacyTokens(data.user)
// useSyncExternalStore требует стабильную ссылку на снапшот между изменениями — пересобираем
// объект состояния только в notify(), не на каждый вызов getState()/селектора.
let cachedState: AuthState = buildState()
const listeners = new Set<() => void>()

function buildState(): AuthState {
  return { ...data, setSession, setAccessToken, clear }
}

// Оповещение подписчиков (AppRouter пересобирает дерево по роли) отложено в макротаск: иначе
// пересборка рвёт синхронно ещё выполняющийся onSuccess мутации логина (найдено живой проверкой).
// getState() обновляется сразу, отложено только уведомление React о ре-рендере.
let broadcastScheduled = false

function broadcast(): void {
  broadcastScheduled = false
  listeners.forEach((listener) => {
    listener()
  })
}

function notify(): void {
  cachedState = buildState()
  if (!broadcastScheduled) {
    broadcastScheduled = true
    setTimeout(broadcast, 0)
  }
}

function setSession(session: AuthSession): void {
  data = { accessToken: session.accessToken, user: session.user }
  persistUser(session.user)
  notify()
}

function setAccessToken(accessToken: string | null): void {
  data = { ...data, accessToken }
  notify()
}

function clear(): void {
  data = { accessToken: null, user: null }
  persistUser(null)
  notify()
}

function getState(): AuthState {
  return cachedState
}

/** Тестовый хелпер — та же роль, что `useAuthStore.setState` в zustand-версии (apps/pharmacy). */
function setState(partial: Partial<AuthData>): void {
  data = { ...data, ...partial }
  notify()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function useAuthStoreHook<T>(selector: (state: AuthState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(cachedState))
}

export const useAuthStore = Object.assign(useAuthStoreHook, { getState, setState })
