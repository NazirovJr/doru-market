import { describe, expect, it } from 'vitest'
import type { CustomerOrderDetailRow } from '@/modules/orders/application/ports/customer-orders-read.port.js'
import { buildStatusHistory, canRequestReturn } from './customer-order-actions.policy.js'

const NOW = new Date('2026-03-10T12:00:00.000Z')
const HOUR_MS = 3_600_000

function row(overrides: Partial<CustomerOrderDetailRow> = {}): CustomerOrderDetailRow {
  return {
    id: 'o1',
    orderNumber: 'DT-1',
    status: 'delivered',
    paymentMethod: 'alif_mobi',
    itemsTotalDiram: 1000,
    deliveryFeeDiram: 0,
    totalAmountDiram: 1000,
    deliveryAddress: 'addr',
    cancelReason: null,
    createdAt: new Date('2026-03-10T08:00:00.000Z'),
    updatedAt: new Date('2026-03-10T11:00:00.000Z'),
    processingStartedAt: null,
    pickedUpAt: null,
    deliveredAt: new Date(NOW.getTime() - HOUR_MS),
    pharmacy: null,
    items: [],
    ...overrides,
  }
}

describe('canRequestReturn', () => {
  const ctx = { disputeWindowHours: 24, hasActiveReturn: false }

  it('delivered внутри окна спора — можно', () => {
    expect(canRequestReturn(row(), ctx, NOW)).toBe(true)
  })

  it('delivered после окна — нельзя', () => {
    const delivered = new Date(NOW.getTime() - 25 * HOUR_MS)
    expect(canRequestReturn(row({ deliveredAt: delivered }), ctx, NOW)).toBe(false)
  })

  it('picked_up — нельзя: покупателю в форме нет допустимых причин для этого статуса', () => {
    expect(canRequestReturn(row({ status: 'picked_up', deliveredAt: null }), ctx, NOW)).toBe(false)
  })

  it('есть незавершённый возврат — нельзя', () => {
    expect(canRequestReturn(row(), { ...ctx, hasActiveReturn: true }, NOW)).toBe(false)
  })

  it.each(['pending_payment', 'confirmed', 'paid_escrow', 'processing', 'cancelled', 'refunded', 'return_in_progress'] as const)(
    'статус %s — нельзя',
    (status) => {
      expect(canRequestReturn(row({ status, deliveredAt: null }), ctx, NOW)).toBe(false)
    },
  )

  it('delivered без deliveredAt — нельзя', () => {
    expect(canRequestReturn(row({ deliveredAt: null }), ctx, NOW)).toBe(false)
  })
})

describe('buildStatusHistory', () => {
  it('non-cash начинается с pending_payment, cash_courier — с confirmed', () => {
    expect(buildStatusHistory(row({ status: 'pending_payment', deliveredAt: null }))[0]?.status).toBe('pending_payment')
    expect(buildStatusHistory(row({ status: 'confirmed', paymentMethod: 'cash_courier', deliveredAt: null }))[0]?.status).toBe('confirmed')
  })

  it('доставленный заказ проходит стадии по меткам времени', () => {
    const history = buildStatusHistory(
      row({ processingStartedAt: new Date('2026-03-10T09:00:00.000Z'), pickedUpAt: new Date('2026-03-10T10:00:00.000Z') }),
    )
    expect(history.map((e) => e.status)).toEqual(['pending_payment', 'processing', 'picked_up', 'delivered'])
  })

  it('отменённый заказ добавляет cancelled по updatedAt', () => {
    const history = buildStatusHistory(row({ status: 'cancelled', deliveredAt: null }))
    expect(history.at(-1)).toEqual({ status: 'cancelled', at: '2026-03-10T11:00:00.000Z' })
  })

  it('paid_escrow без метки обработки показывается последним шагом', () => {
    const history = buildStatusHistory(row({ status: 'paid_escrow', deliveredAt: null }))
    expect(history.map((e) => e.status)).toEqual(['pending_payment', 'paid_escrow'])
  })
})
