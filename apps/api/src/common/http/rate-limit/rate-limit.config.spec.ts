import { HttpException } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import type { JwtSignerPort } from '@/modules/auth/index.js'
import type { AppConfigService } from '@/config/app-config.service.js'
import {
  RATE_LIMIT_WINDOW_MS,
  buildRateLimitOptions,
  isRateLimitExemptPath,
  resolveRateLimitKey,
} from './rate-limit.config.js'

const USER_LIMIT = 300
const ANON_LIMIT = 60

function request(parts: { authorization?: string; ip?: string; url?: string }): FastifyRequest {
  return {
    headers: parts.authorization === undefined ? {} : { authorization: parts.authorization },
    ip: parts.ip ?? '203.0.113.7',
    url: parts.url ?? '/api/v1/medicines',
  } as unknown as FastifyRequest
}

function signer(verify: JwtSignerPort['verify']): JwtSignerPort {
  return { verify } as unknown as JwtSignerPort
}

const rejectingSigner = signer(() => ({ ok: false, error: 'invalid' }) as never)

describe('isRateLimitExemptPath', () => {
  it.each([
    '/health',
    '/ready',
    '/health?probe=1',
    '/api/v1/internal/orders/1/system-cancel',
    '/api/v1/payments/webhook/mock',
  ])('путь %s не лимитируется', (url) => {
    expect(isRateLimitExemptPath(url)).toBe(true)
  })

  it.each(['/api/v1/medicines', '/healthz', '/api/v1/payments/invoices'])('путь %s лимитируется', (url) => {
    expect(isRateLimitExemptPath(url)).toBe(false)
  })
})

describe('resolveRateLimitKey', () => {
  it('валидный Bearer-токен даёт ключ по userId', () => {
    const verify = vi.fn(() => ({ ok: true, value: { sub: 'user-1' } }) as never)
    expect(resolveRateLimitKey(request({ authorization: 'Bearer good.jwt' }), signer(verify))).toBe(
      'user:user-1',
    )
    expect(verify).toHaveBeenCalledWith('good.jwt')
  })

  it('невалидная подпись не даёт обойти IP-лимит', () => {
    expect(resolveRateLimitKey(request({ authorization: 'Bearer forged' }), rejectingSigner)).toBe(
      'ip:203.0.113.7',
    )
  })

  it('заголовок не Bearer игнорируется без вызова верификации', () => {
    const verify = vi.fn()
    expect(resolveRateLimitKey(request({ authorization: 'Basic abc' }), signer(verify))).toBe(
      'ip:203.0.113.7',
    )
    expect(verify).not.toHaveBeenCalled()
  })

  it('без Authorization ключ строится по IP', () => {
    expect(resolveRateLimitKey(request({}), rejectingSigner)).toBe('ip:203.0.113.7')
  })
})

describe('buildRateLimitOptions', () => {
  const config = {
    rateLimitUserPerMin: USER_LIMIT,
    rateLimitAnonPerMin: ANON_LIMIT,
  } as unknown as AppConfigService
  const redis = {} as never
  const build = (jwtSigner: JwtSignerPort = rejectingSigner): ReturnType<typeof buildRateLimitOptions> =>
    buildRateLimitOptions(config, { redis, jwtSigner })

  it('окно — минута, хранилище — переданный Redis', () => {
    const options = build()
    expect(options.timeWindow).toBe(RATE_LIMIT_WINDOW_MS)
    expect(options.redis).toBe(redis)
  })

  it('allowList пропускает health и не пропускает обычные маршруты', () => {
    const { allowList } = build()
    expect(typeof allowList).toBe('function')
    const allow = allowList as (request: FastifyRequest) => boolean
    expect(allow(request({ url: '/health' }))).toBe(true)
    expect(allow(request({ url: '/api/v1/medicines' }))).toBe(false)
  })

  it('max зависит от типа ключа: пользователь или аноним', () => {
    const max = build().max as (request: FastifyRequest, key: string) => number
    expect(max(request({}), 'user:u1')).toBe(USER_LIMIT)
    expect(max(request({}), 'ip:1.2.3.4')).toBe(ANON_LIMIT)
  })

  it('keyGenerator использует верификацию токена', () => {
    const verify = vi.fn(() => ({ ok: true, value: { sub: 'u9' } }) as never)
    const keyGenerator = build(signer(verify)).keyGenerator as (request: FastifyRequest) => string
    expect(keyGenerator(request({ authorization: 'Bearer t' }))).toBe('user:u9')
  })

  it('errorResponseBuilder возвращает HttpException 429 с кодом RATE_LIMITED', () => {
    const builder = build().errorResponseBuilder as unknown as (
      r: FastifyRequest,
      c: { after: string },
    ) => HttpException
    const exception = builder(request({}), { after: '30 seconds' })
    expect(exception).toBeInstanceOf(HttpException)
    expect(exception.getStatus()).toBe(429)
    expect(JSON.stringify(exception.getResponse())).toContain('RATE_LIMITED')
    expect(JSON.stringify(exception.getResponse())).toContain('30 seconds')
  })
})
