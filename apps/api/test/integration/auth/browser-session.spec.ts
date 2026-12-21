/**
 * Регрессия аудита M8: браузер (`X-Auth-Client`) получает refresh-токен только в HttpOnly-cookie,
 * вход → обновление → выход проходят без токена в теле. Мобильный контракт (токен в теле) не меняется.
 */
import type { Server } from 'node:http'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMS_PROVIDER, type SmsProviderPort } from '@/modules/auth/application/ports/sms-provider.port.js'
import { createTestApp, type TestApp } from './__tests__/test-app.js'

const PHONE = '+992917123456'

interface TokensBody {
  readonly data: { readonly accessToken: string; readonly refreshToken?: string }
}

describe('auth.browser-session (аудит M8)', () => {
  let ctx: TestApp
  let httpServer: Server

  beforeEach(async () => {
    ctx = await createTestApp()
    httpServer = ctx.httpServer
  })

  afterEach(async () => {
    await ctx.close()
  })

  /** Запрос веб-приложения: называет себя и прикладывает cookie, если она есть. */
  function browserPost(
    path: string,
    options: { client?: string; cookie?: string; body?: object } = {},
  ): request.Test {
    const post = request(httpServer)
      .post(path)
      .set('X-Auth-Client', options.client ?? 'web')
    return (options.cookie === undefined ? post : post.set('Cookie', options.cookie)).send(options.body ?? {})
  }

  function setCookieOf(response: request.Response): string {
    return (response.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? ''
  }

  const cookieOf = (response: request.Response): string => setCookieOf(response).split(';')[0] ?? ''

  async function login(): Promise<request.Response> {
    const otp = await request(httpServer).post('/api/v1/auth/otp/request').send({ phone: PHONE }).expect(202)
    const { otpRequestId } = (otp.body as { data: { otpRequestId: string } }).data
    const sms = ctx.app.get<unknown>(SMS_PROVIDER) as SmsProviderPort & {
      peekLast: () => { code: string } | null
    }
    return browserPost('/api/v1/auth/otp/verify', {
      body: { otpRequestId, code: sms.peekLast()?.code },
    }).expect(200)
  }

  it('вход: токен в HttpOnly SameSite=Strict cookie, в теле его нет', async () => {
    const response = await login()

    expect((response.body as TokensBody).data.refreshToken).toBeUndefined()
    expect(setCookieOf(response)).toMatch(
      /^dorutj_rt_web=[\w-]+; Path=\/api\/v1\/auth; Max-Age=2592000; HttpOnly; SameSite=Strict$/,
    )
  })

  it('обновление по cookie ротирует токен; старая cookie после этого отзывает сессию', async () => {
    const first = cookieOf(await login())

    const refreshed = await browserPost('/api/v1/auth/refresh', { cookie: first }).expect(200)
    expect((refreshed.body as TokensBody).data.accessToken).toBeTypeOf('string')
    expect((refreshed.body as TokensBody).data.refreshToken).toBeUndefined()
    const second = cookieOf(refreshed)
    expect(second).not.toBe(first)

    const reused = await browserPost('/api/v1/auth/refresh', { cookie: first })
    expect(reused.status).toBe(401)
    expect(reused.body).toMatchObject({ error: { code: 'REFRESH_TOKEN_REUSE_DETECTED' } })
    expect(setCookieOf(reused)).toContain('dorutj_rt_web=; Path=/api/v1/auth; Max-Age=0')
    await browserPost('/api/v1/auth/refresh', { cookie: second }).expect(401)
  })

  it('без cookie, с cookie другого приложения или без X-Auth-Client обновления нет', async () => {
    const cookie = cookieOf(await login())
    const token = cookie.split('=')[1] ?? ''

    await browserPost('/api/v1/auth/refresh').expect(401)
    await browserPost('/api/v1/auth/refresh', { client: 'admin', cookie }).expect(401)
    // Токен в теле браузеру не помогает: источник только cookie.
    await browserPost('/api/v1/auth/refresh', { body: { refreshToken: token } }).expect(401)
    // Простая межсайтовая форма не ставит X-Auth-Client: cookie без него не читается.
    await request(httpServer).post('/api/v1/auth/refresh').set('Cookie', cookie).send({}).expect(400)
    // Ни одна из попыток не задела саму сессию.
    await browserPost('/api/v1/auth/refresh', { cookie }).expect(200)
  })

  it('выход отзывает сессию и гасит cookie без access-токена; повторный выход и выход без cookie — 204', async () => {
    const response = await login()
    const cookie = cookieOf(response)
    const { accessToken } = (response.body as TokensBody).data

    const logout = await browserPost('/api/v1/auth/browser/logout', { cookie }).expect(204)

    expect(setCookieOf(logout)).toContain('dorutj_rt_web=; Path=/api/v1/auth; Max-Age=0')
    await request(httpServer).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(401)
    await browserPost('/api/v1/auth/refresh', { cookie }).expect(401)
    await browserPost('/api/v1/auth/browser/logout', { cookie }).expect(204)
    await browserPost('/api/v1/auth/browser/logout').expect(204)
  })
})
