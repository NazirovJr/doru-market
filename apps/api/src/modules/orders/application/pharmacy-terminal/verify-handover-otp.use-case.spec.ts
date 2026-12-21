/**
 * `VerifyHandoverOtpUseCase` — сверка кода вручения. Фейковая транзакция здесь ОТКАТЫВАЕТ запись
 * при исключении, как настоящая: иначе тест не увидел бы дефект H1 аудита (счётчик попыток
 * терялся вместе с транзакцией, и 4-значный код можно было перебрать).
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { isOk } from '@dorutj/domain-kernel'
import {
  HandoverOtpNotFoundError,
  OtpAttemptsExceededError,
  OtpExpiredError,
  OtpMismatchError,
} from '@dorutj/contracts'
import type { OtpCodeRecord, OtpCodesRepository, UnitOfWorkPort } from '@/modules/auth/index.js'
import { Order } from '@/modules/orders/domain/order.entity.js'
import { InMemoryOrderRepository } from '@/modules/orders/testing/fixtures/in-memory-order-repository.fixture.js'
import {
  validOrderCreateCommand,
  validOrderItemCommand,
} from '@/modules/orders/testing/fixtures/order-create-command.fixture.js'
import { VerifyHandoverOtpUseCase } from './verify-handover-otp.use-case.js'

const NOW = new Date('2026-12-21T12:00:00.000Z')
const TENANT_ID = 'tenant-1'
const OTP_ID = 'otp-id-1'
const RIGHT_CODE = '4821'
const WRONG_CODE = '0000'
const MAX_ATTEMPTS = 5

async function makeHarness(
  input: { readonly handoverOtpId?: string | null; readonly expiresAt?: Date } = {},
) {
  const orders = new InMemoryOrderRepository()
  const created = Order.create(
    validOrderCreateCommand({ tenantId: TENANT_ID, items: [validOrderItemCommand()] }),
  )
  if (!isOk(created)) throw new Error('fixture: expected Ok')
  const order = Order.restore({
    ...created.value.toSnapshot(),
    status: 'picked_up',
    handoverOtpId: input.handoverOtpId === undefined ? OTP_ID : input.handoverOtpId,
  })
  await orders.save(order)

  let record: OtpCodeRecord = {
    id: OTP_ID,
    tenantId: TENANT_ID,
    subjectRef: order.id,
    purpose: 'delivery_handover',
    codeHash: createHash('sha256').update(`${RIGHT_CODE}:${OTP_ID}`).digest('hex'),
    plainCode: RIGHT_CODE,
    attempts: 0,
    issuedAt: NOW,
    expiresAt: input.expiresAt ?? new Date(NOW.getTime() + 900_000),
    consumedAt: null,
  }
  const otpCodes: OtpCodesRepository = {
    create: vi.fn(),
    findById: vi.fn(),
    findByIdForUpdate: () => Promise.resolve(record),
    markConsumed: (_tx, _id, now) => {
      record = { ...record, consumedAt: now }
      return Promise.resolve()
    },
    incrementAttempts: () => {
      record = { ...record, attempts: record.attempts + 1 }
      return Promise.resolve()
    },
    findActiveBySubject: vi.fn(),
    countBySubjectAndPurpose: vi.fn(),
    supersedeUnconsumed: vi.fn(),
  }
  const rollingBackUow: UnitOfWorkPort = {
    run: async (callback) => {
      const before = record
      try {
        return await callback(null)
      } catch (error) {
        record = before
        throw error
      }
    },
  }
  const useCase = new VerifyHandoverOtpUseCase(orders, otpCodes, rollingBackUow)
  return {
    verify: (candidateCode: string) =>
      useCase.execute({ orderId: order.id, tenantId: TENANT_ID, candidateCode, now: NOW }),
    currentRecord: () => record,
  }
}

describe('VerifyHandoverOtpUseCase', () => {
  it('верный код принимается и гасится, второй раз не проходит', async () => {
    const h = await makeHarness()

    await h.verify(RIGHT_CODE)

    expect(h.currentRecord().consumedAt).toEqual(NOW)
    await expect(h.verify(RIGHT_CODE)).rejects.toBeInstanceOf(OtpMismatchError)
  })

  it('неверная попытка остаётся в счётчике, хотя наружу летит ошибка', async () => {
    const h = await makeHarness()

    await expect(h.verify(WRONG_CODE)).rejects.toBeInstanceOf(OtpMismatchError)

    expect(h.currentRecord().attempts).toBe(1)
  })

  it('после 5 неверных кодов отклоняется даже верный', async () => {
    const h = await makeHarness()
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await expect(h.verify(WRONG_CODE)).rejects.toBeInstanceOf(OtpMismatchError)
    }

    await expect(h.verify(RIGHT_CODE)).rejects.toBeInstanceOf(OtpAttemptsExceededError)

    expect(h.currentRecord().consumedAt).toBeNull()
  })

  it('истёкший код отклоняется, попытка тоже считается', async () => {
    const h = await makeHarness({ expiresAt: new Date(NOW.getTime() - 1) })

    await expect(h.verify(RIGHT_CODE)).rejects.toBeInstanceOf(OtpExpiredError)

    expect(h.currentRecord().attempts).toBe(1)
  })

  it('код для заказа не выпускался — HandoverOtpNotFoundError', async () => {
    const h = await makeHarness({ handoverOtpId: null })

    await expect(h.verify(RIGHT_CODE)).rejects.toBeInstanceOf(HandoverOtpNotFoundError)
  })
})
