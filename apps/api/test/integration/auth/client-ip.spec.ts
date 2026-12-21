/**
 * DTJ-447 — реальный IP клиента в auth. Лимит `ip1h` у `POST /auth/otp/request` считается по
 * `request.ip` (за доверенным прокси — из `X-Forwarded-For`), а не по общему литералу.
 */
import { randomInt } from 'node:crypto'
import type { Server } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { SMS_PROVIDER, type SmsProviderPort } from '@/modules/auth/application/ports/sms-provider.port.js'
import { DRIZZLE_DB, type DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { authSessions } from '@/db/schema/auth-sessions.js'
import { createTestApp, type TestApp } from './__tests__/test-app.js'

/** = OTP_REQUEST_MAX_PER_IP_PER_HOUR в тестовом ENV (`test-app.ts`). */
const MAX_PER_IP_PER_HOUR = 20
const PHONE_SUFFIX_MAX = 10_000_000
const XFF = 'x-forwarded-for'
const HTTP_ACCEPTED = 202
const HTTP_TOO_MANY = 429

function uniquePhone(): string {
  return `+99291${String(randomInt(0, PHONE_SUFFIX_MAX)).padStart(7, '0')}`
}

async function requestOtp(server: Server, forwardedFor: string): Promise<number> {
  const res = await request(server)
    .post('/api/v1/auth/otp/request')
    .set(XFF, forwardedFor)
    .send({ phone: uniquePhone() })
  return res.status
}

async function exhaustIpLimit(server: Server, forwardedFor: string): Promise<void> {
  for (let i = 0; i < MAX_PER_IP_PER_HOUR; i += 1) {
    expect(await requestOtp(server, forwardedFor)).toBe(HTTP_ACCEPTED)
  }
  expect(await requestOtp(server, forwardedFor)).toBe(HTTP_TOO_MANY)
}

describe('auth — реальный IP клиента (DTJ-447)', () => {
  let ctx: TestApp

  afterEach(async () => {
    await ctx.close()
  })

  it('за доверенным прокси лимит ip1h одного клиента не влияет на другого', async () => {
    ctx = await createTestApp()
    await exhaustIpLimit(ctx.httpServer, '198.51.100.10')
    expect(await requestOtp(ctx.httpServer, '198.51.100.11')).toBe(HTTP_ACCEPTED)
  })

  it('лишний левый элемент X-Forwarded-For (подделка клиентом) не даёт обойти лимит', async () => {
    ctx = await createTestApp()
    await exhaustIpLimit(ctx.httpServer, '198.51.100.20')
    expect(await requestOtp(ctx.httpServer, '203.0.113.99, 198.51.100.20')).toBe(HTTP_TOO_MANY)
  })

  it('без доверенного прокси X-Forwarded-For игнорируется: IP = адрес сокета', async () => {
    ctx = await createTestApp({ behindProxy: false })
    await exhaustIpLimit(ctx.httpServer, '198.51.100.30')
    expect(await requestOtp(ctx.httpServer, '198.51.100.31')).toBe(HTTP_TOO_MANY)
  })

  it('в auth_sessions пишется реальный IP клиента', async () => {
    ctx = await createTestApp()
    const sms = ctx.app.get<unknown>(SMS_PROVIDER) as SmsProviderPort & {
      peekLast: () => { code: string } | null
    }
    const phone = uniquePhone()
    const clientIp = '198.51.100.40'
    const req = await request(ctx.httpServer)
      .post('/api/v1/auth/otp/request')
      .set(XFF, clientIp)
      .send({ phone })
    const otpRequestId = (req.body as { data: { otpRequestId: string } }).data.otpRequestId
    const code = sms.peekLast()?.code
    await request(ctx.httpServer)
      .post('/api/v1/auth/otp/verify')
      .set(XFF, clientIp)
      .send({ otpRequestId, code })
      .expect(200)

    const rows = await ctx.app.get<DrizzleDb>(DRIZZLE_DB).select().from(authSessions)
    expect(rows.map((r) => r.ipAddress)).toEqual([clientIp])
  })
})
