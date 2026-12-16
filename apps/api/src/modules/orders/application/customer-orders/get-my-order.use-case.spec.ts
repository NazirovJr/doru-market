import { describe, expect, it, vi } from 'vitest'
import { isOk } from '@dorutj/domain-kernel'
import { NotFoundError, type OrderStatus } from '@dorutj/contracts'
import type { Clock } from '@/shared-kernel/application/ports/clock.port.js'
import type { OrdersFacade } from '@/modules/orders/application/orders.facade.js'
import type { CustomerOrderDetailRow, CustomerOrdersReadPort } from '@/modules/orders/application/ports/customer-orders-read.port.js'
import { Order } from '@/modules/orders/domain/order.entity.js'
import { validOrderCreateCommand } from '@/modules/orders/testing/fixtures/order-create-command.fixture.js'
import { GetMyOrderUseCase } from './get-my-order.use-case.js'

const NOW = new Date('2026-03-10T12:00:00.000Z')
const CLOCK_STUB: Clock = { now: () => NOW }

function domainOrder(status: OrderStatus): Order {
  const paymentMethod = status === 'confirmed' ? 'cash_courier' : 'alif_mobi'
  const created = Order.create(validOrderCreateCommand({ customerId: 'c1', pharmacyId: 'pharmacy-1', paymentMethod }))
  if (!isOk(created)) throw new Error('fixture: expected Ok')
  return Order.restore({ ...created.value.toSnapshot(), status })
}

function detailRow(status: OrderStatus): CustomerOrderDetailRow {
  return {
    id: 'o1',
    orderNumber: 'DT-1',
    status,
    paymentMethod: 'alif_mobi',
    itemsTotalDiram: 2000,
    deliveryFeeDiram: 150,
    totalAmountDiram: 2150,
    deliveryAddress: 'ул. Рудаки 1',
    cancelReason: null,
    createdAt: new Date('2026-03-10T08:00:00.000Z'),
    updatedAt: new Date('2026-03-10T09:00:00.000Z'),
    processingStartedAt: null,
    pickedUpAt: null,
    deliveredAt: status === 'delivered' ? new Date('2026-03-10T11:00:00.000Z') : null,
    pharmacy: { id: 'ph1', name: 'Аптека', address: 'ул. Сомони 5', phone: '+992900000000' },
    items: [{ id: 'i1', medicineId: 'm1', medicineName: 'Парацетамол', quantity: 2, unitPriceDiram: 1000, totalPriceDiram: 2000 }],
  }
}

function setup(detail: CustomerOrderDetailRow | null, order: Order | null, hasActiveReturn = false) {
  const findDetail = vi.fn<CustomerOrdersReadPort['findDetail']>().mockResolvedValue(detail)
  const repository: CustomerOrdersReadPort = {
    list: vi.fn(),
    findDetail,
    getReturnContext: vi.fn().mockResolvedValue({ disputeWindowHours: 24, hasActiveReturn }),
  }
  const getOrderById = vi.fn().mockResolvedValue(order)
  const facade = { getOrderById } as unknown as OrdersFacade
  return { useCase: new GetMyOrderUseCase(repository, facade, CLOCK_STUB), findDetail, getOrderById }
}

const cmd = { tenantId: 't1', customerId: 'c1', orderId: 'o1' }

describe('GetMyOrderUseCase', () => {
  it('отдаёт детали, историю и действия для оплаченного заказа (можно отменить, нельзя вернуть)', async () => {
    const { useCase, findDetail } = setup(detailRow('paid_escrow'), domainOrder('paid_escrow'))
    const result = await useCase.execute(cmd)
    expect(findDetail).toHaveBeenCalledWith('t1', 'c1', 'o1')
    expect(result.actions).toEqual({ canCancel: true, canRequestReturn: false })
    expect(result.items[0]?.medicineName).toBe('Парацетамол')
    expect(result.totalAmountDiram).toBe(2150)
    expect(result.statusHistory.map((e) => e.status)).toEqual(['pending_payment', 'paid_escrow'])
  })

  it('доставленный заказ в окне спора: нельзя отменить, можно вернуть', async () => {
    const { useCase } = setup(detailRow('delivered'), domainOrder('delivered'))
    const result = await useCase.execute(cmd)
    expect(result.actions).toEqual({ canCancel: false, canRequestReturn: true })
  })

  it('активный возврат блокирует повторный запрос', async () => {
    const { useCase } = setup(detailRow('delivered'), domainOrder('delivered'), true)
    expect((await useCase.execute(cmd)).actions.canRequestReturn).toBe(false)
  })

  it('чужой/несуществующий заказ → NotFoundError', async () => {
    const { useCase, getOrderById } = setup(null, domainOrder('processing'))
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(NotFoundError)
    expect(getOrderById).not.toHaveBeenCalled()
  })

  it('заказ не найден в домене → NotFoundError', async () => {
    const { useCase } = setup(detailRow('processing'), null)
    await expect(useCase.execute(cmd)).rejects.toBeInstanceOf(NotFoundError)
  })
})
