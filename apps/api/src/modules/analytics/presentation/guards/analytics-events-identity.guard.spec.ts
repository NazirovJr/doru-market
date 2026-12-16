import { UnauthorizedException, type ExecutionContext } from '@nestjs/common'
import { describe, expect, it, vi } from 'vitest'
import { ok, err } from '@dorutj/domain-kernel'
import type { JwtClaims, JwtSignerPort, SessionStatusService } from '@/modules/auth/index.js'
import { TenantContext } from '@/common/context/tenant-context.js'
import { AnalyticsEventsIdentityGuard } from './analytics-events-identity.guard.js'

const CLAIMS: JwtClaims = {
  sub: 'user-1',
  role: 'customer',
  tenantId: 'tenant-1',
  pharmacyId: null,
  chainId: null,
  sessionId: 'session-1',
}

interface Req {
  headers: Record<string, string | undefined>
  analyticsUserId?: string | null
}

function buildContext(headers: Req['headers']): { context: ExecutionContext; request: Req } {
  const request: Req = { headers }
  const context = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext
  return { context, request }
}

function buildGuard(options: { revoked?: boolean; verify?: JwtSignerPort['verify'] } = {}): {
  guard: AnalyticsEventsIdentityGuard
  isRevoked: ReturnType<typeof vi.fn>
} {
  const jwtSigner: JwtSignerPort = { sign: vi.fn(() => 'token'), verify: options.verify ?? vi.fn(() => ok(CLAIMS)) }
  const isRevoked = vi.fn(() => Promise.resolve(options.revoked ?? false))
  const guard = new AnalyticsEventsIdentityGuard(jwtSigner, { isRevoked } as unknown as SessionStatusService)
  return { guard, isRevoked }
}

function inTenant<T>(tenantId: string, fn: () => T): T {
  return TenantContext.run(TenantContext.forTenant({ tenantId, slug: 's', chainId: null, isNeutral: false }), fn)
}

describe('AnalyticsEventsIdentityGuard', () => {
  it('без Authorization — аноним, статус сессии не проверяется', async () => {
    const { guard, isRevoked } = buildGuard()
    const { context, request } = buildContext({})

    await expect(guard.canActivate(context)).resolves.toBe(true)
    expect(request.analyticsUserId).toBeNull()
    expect(isRevoked).not.toHaveBeenCalled()
  })

  it('валидный Bearer с активной сессией — userId из claims', async () => {
    const { guard, isRevoked } = buildGuard()
    const { context, request } = buildContext({ authorization: 'Bearer ok' })

    await inTenant('tenant-1', () => guard.canActivate(context))

    expect(request.analyticsUserId).toBe('user-1')
    expect(isRevoked).toHaveBeenCalledWith('session-1')
  })

  it('отозванная сессия — 401 TOKEN_INVALID, событие не приписывается пользователю', async () => {
    const { guard } = buildGuard({ revoked: true })
    const { context, request } = buildContext({ authorization: 'Bearer ok' })

    await expect(inTenant('tenant-1', () => guard.canActivate(context))).rejects.toMatchObject({
      response: { code: 'TOKEN_INVALID' },
    })
    expect(request.analyticsUserId).toBeUndefined()
  })

  it('подделанный токен — 401', async () => {
    const verify = vi.fn(() => err({ code: 'INVALID_SIGNATURE' as const, message: 'bad', name: 'JwtVerificationError' } as never))
    const { guard } = buildGuard({ verify })
    const { context } = buildContext({ authorization: 'Bearer bad' })

    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException)
  })

  it('cross-tenant — 401 без обращения к статусу сессии', async () => {
    const { guard, isRevoked } = buildGuard()
    const { context } = buildContext({ authorization: 'Bearer ok' })

    await expect(inTenant('tenant-OTHER', () => guard.canActivate(context))).rejects.toThrow(UnauthorizedException)
    expect(isRevoked).not.toHaveBeenCalled()
  })
})
