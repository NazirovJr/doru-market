import { BadRequestException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import type { AppConfigService } from '@/config/app-config.service.js'
import { RefreshTokenTransport, type TokenTransportRequest } from './refresh-token-transport.js'

function buildTransport(isProduction = false): RefreshTokenTransport {
  return new RefreshTokenTransport({ isProduction } as AppConfigService)
}

function buildReply(): { headers: Map<string, string>; header: (name: string, value: string) => void } {
  const headers = new Map<string, string>()
  return {
    headers,
    header: (name, value) => {
      headers.set(name, value)
    },
  }
}

const PAIR = { accessToken: 'access', refreshToken: 'secret-refresh', user: { id: 'u1' } }
const web = (cookie?: string): TokenTransportRequest => ({ headers: { 'x-auth-client': 'web', cookie } })

describe('RefreshTokenTransport.issue', () => {
  it('браузер: refresh только в HttpOnly-cookie, в теле его нет', () => {
    const reply = buildReply()

    const body = buildTransport().issue(web(), reply, PAIR)

    expect(body).toEqual({ accessToken: 'access', user: { id: 'u1' } })
    expect(reply.headers.get('set-cookie')).toBe(
      'dorutj_rt_web=secret-refresh; Path=/api/v1/auth; Max-Age=2592000; HttpOnly; SameSite=Strict',
    )
    expect(reply.headers.get('cache-control')).toBe('no-store')
  })

  it('клиент без X-Auth-Client (мобильный): прежний ответ с токеном в теле, cookie нет', () => {
    const reply = buildReply()
    expect(buildTransport().issue({ headers: {} }, reply, PAIR)).toEqual(PAIR)
    expect(reply.headers.size).toBe(0)
  })

  it.each([
    ['production', true, 'http'],
    ['запрос по https', false, 'https'],
  ])('%s → cookie Secure', (_case, isProduction, protocol) => {
    const reply = buildReply()
    buildTransport(isProduction).issue({ ...web(), protocol }, reply, PAIR)
    expect(reply.headers.get('set-cookie')).toMatch(/; Secure$/)
  })
})

describe('RefreshTokenTransport.read', () => {
  it('браузер: берёт cookie своего приложения, чужую не видит', () => {
    const cookie = 'dorutj_rt_admin=admin-token; dorutj_rt_web=web-token'
    expect(buildTransport().read(web(cookie), undefined)).toBe('web-token')
    expect(buildTransport().read(web('dorutj_rt_admin=admin-token'), undefined)).toBeNull()
  })

  it('браузер: токен из тела игнорируется', () => {
    expect(buildTransport().read(web(), 'body-token')).toBeNull()
  })

  it('без X-Auth-Client cookie игнорируется, токен обязателен в теле', () => {
    const request = { headers: { cookie: 'dorutj_rt_web=web-token' } }
    expect(buildTransport().read(request, 'body-token')).toBe('body-token')
    expect(() => buildTransport().read(request, undefined)).toThrow(BadRequestException)
  })
})

describe('RefreshTokenTransport.clear', () => {
  it('браузеру гасит cookie, остальным ничего не шлёт', () => {
    const browserReply = buildReply()
    buildTransport().clear(web(), browserReply)
    expect(browserReply.headers.get('set-cookie')).toContain('dorutj_rt_web=; Path=/api/v1/auth; Max-Age=0')

    const mobileReply = buildReply()
    buildTransport().clear({ headers: {} }, mobileReply)
    expect(mobileReply.headers.size).toBe(0)
  })
})
