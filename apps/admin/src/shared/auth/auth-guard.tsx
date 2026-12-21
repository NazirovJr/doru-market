import type { ReactElement } from 'react'
import { Navigate, Outlet } from 'react-router'
import type { UserRole } from '@dorutj/contracts'
import { NoAccessPage } from '@/shared/ui/no-access.page'
import { useAuthStore, type AuthState } from './auth-store'

// Роли с доступом к apps/admin (тикет DTJ-434, «Что сделать» п.1) — customer/pharmacist/courier
// технически проходят OTP-verify (эндпоинт роле-агностичен), но отклоняются здесь.
export const ADMIN_ALLOWED_ROLES: readonly UserRole[] = ['super_admin', 'pharmacy_admin', 'support_agent']

export function isAdminRole(role: string): boolean {
  return (ADMIN_ALLOWED_ROLES as readonly string[]).includes(role)
}

type SessionState = Pick<AuthState, 'accessToken' | 'user'>

/** После перезагрузки accessToken ещё не восстановлен, но сохранённый `user` говорит, что вход был. */
function hasSessionState(state: SessionState): boolean {
  return state.accessToken !== null || state.user !== null
}

export function hasAdminAccess(state: SessionState): boolean {
  return state.user === null ? hasSessionState(state) : isAdminRole(state.user.role)
}

export const AuthGuard = (): ReactElement => {
  const isAuthorized = useAuthStore(hasAdminAccess)
  const hasSession = useAuthStore(hasSessionState)
  if (!isAuthorized) {
    // Сессия есть, но роль не админская: вместо возврата на логин показываем причину и кнопку выхода.
    return hasSession ? <NoAccessPage /> : <Navigate to="/login" replace />
  }
  return <Outlet />
}
