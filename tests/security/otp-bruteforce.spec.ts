/**
 * `otp-bruteforce.spec.ts` (TC-NFR-011, SRS-NFR-011/012).
 *
 * TC-NFR-011 (login OTP verify): полный сценарий (5 неверных попыток с убывающим `attemptsLeft`, 6-я — `423 OTP_LOCKED`,
 * затем даже правильный код — `423`, fail-closed) уже есть в `apps/api/test/integration/auth/otp-brute-force.spec.ts`
 * (правило 12 AGENTS.md запрещает копию). Здесь один тонкий smoke-тест: `security-audit` и `integration-tests` —
 * разные CI-job'ы, и `pnpm test:security` не запускает `test:integration` `apps/api`.
 */
import { Pool } from 'pg'
import type { Server } from 'node:http'
import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMS_PROVIDER, type SmsProviderPort } from '@/modules/auth/application/ports/sms-provider.port.js'
import { createTestApp, type TestApp } from '@apitest/integration/auth/__tests__/test-app.js'

const TEST_DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://test:test@localhost:5432/dorutj_test'
const PHONE = '+992917654321'
const INVALID_CODE = '000000'

async function isPostgresReachable(url: string): Promise<boolean> {
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 1_500 })
  try {
    await pool.query('SELECT 1')
    return true
  } catch {
    return false
  } finally {
    await pool.end().catch(() => undefined)
  }
}
const postgresAvailable = await isPostgresReachable(TEST_DATABASE_URL)

interface ErrorBody {
  readonly error: { readonly code: string; readonly details?: Record<string, unknown> }
}
interface RequestOtpBody {
  readonly data: { readonly otpRequestId: string }
}

describe.skipIf(!postgresAvailable)('tests/security/otp-bruteforce (DTJ-425, TC-NFR-011/012)', () => {
  let ctx: TestApp
  let app: INestApplication
  let httpServer: Server
  let sms: SmsProviderPort & { peekLast: () => { code: string } | null }

  beforeEach(async () => {
    ctx = await createTestApp()
    app = ctx.app
    httpServer = ctx.httpServer
    sms = app.get<unknown>(SMS_PROVIDER) as SmsProviderPort & { peekLast: () => { code: string } | null }
  })

  afterEach(async () => {
    await ctx.close()
  })

  it('позитивная ветка: верный код с первой попытки → 200 (нет ложного лока на легитимном логине)', async () => {
    const reqResp = await request(httpServer).post('/api/v1/auth/otp/request').send({ phone: PHONE })
    expect(reqResp.status).toBe(202)
    const otpRequestId = (reqResp.body as RequestOtpBody).data.otpRequestId
    const realCode = sms.peekLast()?.code
    expect(realCode).toBeDefined()

    const verifyResp = await request(httpServer).post('/api/v1/auth/otp/verify').send({ otpRequestId, code: realCode })
    expect(verifyResp.status).toBe(200)
  })

  it('TC-NFR-011 smoke: 6-я verify-попытка блокируется 423 OTP_LOCKED даже с ПРАВИЛЬНЫМ кодом (fail-closed)', async () => {
    const reqResp = await request(httpServer).post('/api/v1/auth/otp/request').send({ phone: PHONE })
    const otpRequestId = (reqResp.body as RequestOtpBody).data.otpRequestId
    const realCode = sms.peekLast()?.code
    expect(realCode).toBeDefined()

    for (let i = 0; i < 5; i += 1) {
      const resp = await request(httpServer).post('/api/v1/auth/otp/verify').send({ otpRequestId, code: INVALID_CODE })
      expect(resp.status, `attempt ${String(i + 1)}/5`).toBe(400)
    }

    const lockedWithRealCode = await request(httpServer)
      .post('/api/v1/auth/otp/verify')
      .send({ otpRequestId, code: realCode })
    expect(lockedWithRealCode.status).toBe(423)
    const body = lockedWithRealCode.body as ErrorBody
    expect(body.error.code).toBe('OTP_LOCKED')
  })

  // TODO(DTJ-425): TC-NFR-012 (OTP вручения курьером клиенту) не покрыт; эндпоинты `delivery` теперь существуют, тест можно добавить.
})
