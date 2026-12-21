import { type AuthUser } from '@/shared/auth/auth-store'

/** Разбор ответа `POST /api/v1/auth/refresh`: сервер отдаёт payload в конверте `{ data }`, плоская форма тоже принимается. */

interface RefreshResponseUser {
  readonly id?: string
  readonly role?: string
  readonly tenantId?: string | null
  readonly phoneNumber?: string | null
  readonly fullName?: string | null
}

interface RefreshResponsePayload {
  readonly accessToken?: string
  readonly user?: RefreshResponseUser
}

export type RefreshResponseBody = RefreshResponsePayload & { readonly data?: RefreshResponsePayload }

function parseRefreshUser(user: RefreshResponseUser | undefined): AuthUser | null {
  if (user === undefined || typeof user.id !== 'string' || typeof user.role !== 'string') {
    return null
  }
  return {
    id: user.id,
    role: user.role,
    tenantId: user.tenantId ?? null,
    phoneNumber: user.phoneNumber ?? null,
    fullName: user.fullName ?? null,
  }
}

export interface ParsedRefreshPayload {
  readonly accessToken: string
  readonly user: AuthUser | null
}

export function parseRefreshPayload(body: RefreshResponseBody): ParsedRefreshPayload | null {
  const payload = body.data ?? body
  if (typeof payload.accessToken !== 'string') {
    return null
  }
  return {
    accessToken: payload.accessToken,
    user: parseRefreshUser(payload.user),
  }
}
