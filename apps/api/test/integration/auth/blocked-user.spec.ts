/**
 * Регрессии аудита H2 и «блокировка не отзывает сессии»: заблокированный пользователь не входит ни одним
 * способом, не продлевает сессию, а выданные ему токены перестают работать сразу.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto'
import request from 'supertest'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMS_PROVIDER, type SmsProviderPort } from '@/modules/auth/application/ports/sms-provider.port.js'
import {
  AUTH_SESSIONS_REPOSITORY,
  type AuthSessionsRepository,
} from '@/modules/auth/application/ports/auth-sessions.repository.port.js'
import { UNIT_OF_WORK, type UnitOfWorkPort } from '@/modules/auth/application/ports/unit-of-work.port.js'
import {
  USERS_REPOSITORY,
  type UsersRepository,
} from '@/modules/auth/application/ports/users.repository.port.js'
import { CLOCK, type Clock } from '@/shared-kernel/index.js'
import { IdentityFacadeAdapter } from '@/modules/admin/infrastructure/adapters/identity-facade.adapter.js'
import { DRIZZLE_DB, type DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { authSessions } from '@/db/schema/auth-sessions.js'
import { users } from '@/db/schema/users.js'
import { createTestApp, type TestApp } from './__tests__/test-app.js'

const PHONE = '+992917123456'
const BLOCKED_PHONE = '+992917123457'
const TEST_BOT_TOKEN = 'test-bot-token-for-integration'
const RACE_ATTEMPTS = 8

interface Tokens {
  readonly accessToken: string
  readonly refreshToken: string
  readonly user: { readonly id: string }
}

function signInitData(telegramUserId: number): string {
  const params: Record<string, string> = {
    auth_date: String(Math.floor(Date.now() / 1000) - 1),
    user: JSON.stringify({ id: telegramUserId, first_name: 'Тест' }),
  }
  const check = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key] ?? ''}`)
    .join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(TEST_BOT_TOKEN).digest()
  return new URLSearchParams({
    ...params,
    hash: createHmac('sha256', secret).update(check).digest('hex'),
  }).toString()
}

describe('auth.blocked-user (аудит H2)', () => {
  let ctx: TestApp
  let db: DrizzleDb
  let sms: SmsProviderPort & { peekLast: () => { code: string } | null }

  beforeEach(async () => {
    ctx = await createTestApp()
    db = ctx.app.get<DrizzleDb>(DRIZZLE_DB)
    sms = ctx.app.get<unknown>(SMS_PROVIDER) as typeof sms
  })

  afterEach(async () => {
    await ctx.close()
  })

  async function requestCode(phone: string): Promise<{ otpRequestId: string; code: string | undefined }> {
    const response = await request(ctx.httpServer)
      .post('/api/v1/auth/otp/request')
      .send({ phone })
      .expect(202)
    const { otpRequestId } = (response.body as { data: { otpRequestId: string } }).data
    return { otpRequestId, code: sms.peekLast()?.code }
  }

  async function login(): Promise<Tokens> {
    const response = await request(ctx.httpServer)
      .post('/api/v1/auth/otp/verify')
      .send(await requestCode(PHONE))
      .expect(200)
    return (response.body as { data: Tokens }).data
  }

  /** Та же операция, что за `PATCH /users/:id` и `PATCH /staff-accounts/:id`. */
  async function block(userId: string): Promise<void> {
    const facade = new IdentityFacadeAdapter(
      ctx.app.get<UsersRepository>(USERS_REPOSITORY),
      ctx.app.get<AuthSessionsRepository>(AUTH_SESSIONS_REPOSITORY),
      ctx.app.get<UnitOfWorkPort>(UNIT_OF_WORK),
      ctx.app.get<Clock>(CLOCK),
    )
    await facade.deactivateUser(userId, { userId: 'admin' })
  }

  async function liveSessions(userId: string): Promise<number> {
    const rows = await db.select().from(authSessions).where(eq(authSessions.userId, userId))
    return rows.filter((row) => row.revokedAt === null).length
  }

  it('блокировка сразу гасит access- и refresh-токены', async () => {
    const tokens = await login()
    const me = (): request.Test =>
      request(ctx.httpServer).get('/api/v1/auth/me').set('Authorization', `Bearer ${tokens.accessToken}`)
    await me().expect(200)

    await block(tokens.user.id)

    await me().expect(401)
    const refresh = await request(ctx.httpServer)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
    expect(refresh.status).toBe(401)
    expect(await liveSessions(tokens.user.id)).toBe(0)
  })

  it('вход по верному OTP → 403 ACCOUNT_BLOCKED, сессии и второй учётки нет', async () => {
    const { user } = await login()
    // Второй код на тот же номер раньше минуты не выдаётся: меняем номер учётки, а не ждём.
    await db.update(users).set({ phoneNumber: BLOCKED_PHONE }).where(eq(users.id, user.id))
    await block(user.id)

    const response = await request(ctx.httpServer)
      .post('/api/v1/auth/otp/verify')
      .send(await requestCode(BLOCKED_PHONE))

    expect(response.status).toBe(403)
    expect(response.body).toMatchObject({ error: { code: 'ACCOUNT_BLOCKED' } })
    expect(await liveSessions(user.id)).toBe(0)
    expect(await db.select().from(users).where(eq(users.phoneNumber, BLOCKED_PHONE))).toHaveLength(1)
  })

  it('вход через Telegram → 403 ACCOUNT_BLOCKED', async () => {
    const telegram = (): request.Test =>
      request(ctx.httpServer)
        .post('/api/v1/auth/telegram')
        .send({ initData: signInitData(424242) })
    const first = await telegram().expect(200)
    await block((first.body as { data: Tokens }).data.user.id)

    const second = await telegram()

    expect(second.status).toBe(403)
    expect(second.body).toMatchObject({ error: { code: 'ACCOUNT_BLOCKED' } })
  })

  it('гонка «блокировка против refresh»: в любом порядке живых сессий не остаётся', async () => {
    for (let attempt = 0; attempt < RACE_ATTEMPTS; attempt += 1) {
      const [user] = await db.insert(users).values({ tenantId: randomUUID(), role: 'pharmacist' }).returning()
      if (user === undefined) throw new Error('user not seeded')
      const refreshToken = await seedSession(user.id, user.tenantId)

      await Promise.all([
        block(user.id),
        request(ctx.httpServer).post('/api/v1/auth/refresh').send({ refreshToken }),
      ])

      expect(await liveSessions(user.id)).toBe(0)
    }
  })

  async function seedSession(userId: string, tenantId: string): Promise<string> {
    const refreshToken = randomUUID()
    const now = new Date()
    await ctx.app.get<AuthSessionsRepository>(AUTH_SESSIONS_REPOSITORY).create({
      id: randomUUID(),
      tenantId,
      userId,
      refreshTokenHash: createHash('sha256').update(refreshToken).digest('hex'),
      deviceLabel: 'browser',
      userAgent: 'test',
      ipAddress: '127.0.0.1',
      absoluteExpiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
    })
    return refreshToken
  }
})
