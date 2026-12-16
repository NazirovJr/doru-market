import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isOk } from '@dorutj/domain-kernel'
import { ForbiddenError, NotFoundError } from '@dorutj/contracts'
import type { Clock } from '@/shared-kernel/index.js'
import { OrdersFacade } from '@/modules/orders/application/orders.facade.js'
import { InMemoryOrderRepository } from '@/modules/orders/testing/fixtures/in-memory-order-repository.fixture.js'
import { validOrderCreateCommand } from '@/modules/orders/testing/fixtures/order-create-command.fixture.js'
import { Order, type OrderSnapshot } from '@/modules/orders/domain/order.entity.js'
import type {
  OrderPaymentOperationsSnapshot,
  OrderPaymentStatusPort,
} from '@/modules/orders/application/ports/order-payment-status.port.js'
import { GetOrderPaymentStatusUseCase } from './get-order-payment-status.use-case.js'

const TENANT_ID = 'tenant-1'
const CUSTOMER_ID = 'customer-1'
const NOW = new Date('2026-06-01T10:00:00Z')

function makeOrder(paymentMethod: 'alif_mobi' | 'cash_courier', overrides: Partial<OrderSnapshot> = {}): Order {
  const created = Order.create(validOrderCreateCommand({ paymentMethod }))
  if (!isOk(created)) throw new Error('fixture: expected Ok')
  return Order.restore({ ...created.value.toSnapshot(), ...overrides })
}

const noOperations: OrderPaymentOperationsSnapshot = { invoice: null, isPaymentConfirmed: false, isPaymentFailed: false }

describe('GetOrderPaymentStatusUseCase', () => {
  let repository: InMemoryOrderRepository
  let getOperationsSnapshot: ReturnType<typeof vi.fn<OrderPaymentStatusPort['getOperationsSnapshot']>>
  let useCase: GetOrderPaymentStatusUseCase

  beforeEach(() => {
    repository = new InMemoryOrderRepository()
    getOperationsSnapshot = vi.fn<OrderPaymentStatusPort['getOperationsSnapshot']>().mockResolvedValue(noOperations)
    const clock: Clock = { now: () => NOW }
    useCase = new GetOrderPaymentStatusUseCase(new OrdersFacade(repository), { getOperationsSnapshot }, clock)
  })

  const query = (orderId: string, overrides: Partial<{ tenantId: string; customerId: string }> = {}) => ({
    tenantId: TENANT_ID,
    orderId,
    customerId: CUSTOMER_ID,
    ...overrides,
  })

  it('наличный заказ → not_required, платежи не читаются', async () => {
    const order = makeOrder('cash_courier')
    repository.seed(order)

    const result = await useCase.execute(query(order.id))

    expect(result.paymentStatus).toBe('not_required')
    expect(result.invoice).toBeNull()
    expect(getOperationsSnapshot).not.toHaveBeenCalled()
  })

  it('безналичный заказ без счёта → invoice_pending', async () => {
    const order = makeOrder('alif_mobi')
    repository.seed(order)

    await expect(useCase.execute(query(order.id))).resolves.toMatchObject({ paymentStatus: 'invoice_pending', invoice: null })
  })

  it('счёт выставлен и не истёк → awaiting_payment со счётом', async () => {
    const order = makeOrder('alif_mobi')
    repository.seed(order)
    const expiresAt = new Date(NOW.getTime() + 60_000)
    getOperationsSnapshot.mockResolvedValue({ ...noOperations, invoice: { providerRef: 'ref-1', qrPayload: 'qr', expiresAt } })

    const result = await useCase.execute(query(order.id))

    expect(result.paymentStatus).toBe('awaiting_payment')
    expect(result.invoice).toEqual({ providerRef: 'ref-1', qrPayload: 'qr', expiresAt: expiresAt.toISOString() })
    expect(result.totalAmountDiram).toBe(Number(order.totalAmount.diram))
  })

  it('счёт истёк без оплаты → expired', async () => {
    const order = makeOrder('alif_mobi')
    repository.seed(order)
    getOperationsSnapshot.mockResolvedValue({
      ...noOperations,
      invoice: { providerRef: 'ref-1', qrPayload: 'qr', expiresAt: new Date(NOW.getTime() - 1) },
    })

    await expect(useCase.execute(query(order.id))).resolves.toMatchObject({ paymentStatus: 'expired' })
  })

  it('подтверждённая банком оплата → paid, даже если счёт формально истёк', async () => {
    const order = makeOrder('alif_mobi')
    repository.seed(order)
    getOperationsSnapshot.mockResolvedValue({
      invoice: { providerRef: 'ref-1', qrPayload: 'qr', expiresAt: new Date(NOW.getTime() - 1) },
      isPaymentConfirmed: true,
      isPaymentFailed: false,
    })

    await expect(useCase.execute(query(order.id))).resolves.toMatchObject({ paymentStatus: 'paid' })
  })

  it('отказ банка → failed', async () => {
    const order = makeOrder('alif_mobi')
    repository.seed(order)
    getOperationsSnapshot.mockResolvedValue({ ...noOperations, isPaymentFailed: true })

    await expect(useCase.execute(query(order.id))).resolves.toMatchObject({ paymentStatus: 'failed' })
  })

  it('несуществующий заказ и чужой тенант → NotFoundError', async () => {
    const order = makeOrder('alif_mobi', { tenantId: 'other-tenant' })
    repository.seed(order)

    await expect(useCase.execute(query('does-not-exist'))).rejects.toBeInstanceOf(NotFoundError)
    await expect(useCase.execute(query(order.id))).rejects.toBeInstanceOf(NotFoundError)
    expect(getOperationsSnapshot).not.toHaveBeenCalled()
  })

  it('заказ другого покупателя того же тенанта → ForbiddenError, платежи не читаются', async () => {
    const order = makeOrder('alif_mobi')
    repository.seed(order)

    await expect(useCase.execute(query(order.id, { customerId: 'someone-else' }))).rejects.toBeInstanceOf(ForbiddenError)
    expect(getOperationsSnapshot).not.toHaveBeenCalled()
  })
})
