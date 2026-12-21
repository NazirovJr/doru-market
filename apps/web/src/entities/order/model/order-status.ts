import type { OrderStatus } from '@dorutj/contracts'

export type OrderStatusTone = 'success' | 'danger' | 'warning' | 'neutral'

const TONE_BY_STATUS: Readonly<Record<OrderStatus, OrderStatusTone>> = {
  pending_payment: 'warning',
  confirmed: 'neutral',
  paid_escrow: 'neutral',
  processing: 'neutral',
  picked_up: 'neutral',
  delivered: 'success',
  cancelled: 'danger',
  refunded: 'danger',
  return_in_progress: 'warning',
}

/** Терминальные стадии: на шкале они «завершены», а не «текущий шаг». */
const FINAL_STATUSES: ReadonlySet<OrderStatus> = new Set(['delivered', 'cancelled', 'refunded'])

export function orderStatusTone(status: OrderStatus): OrderStatusTone {
  return TONE_BY_STATUS[status]
}

export function isFinalOrderStatus(status: OrderStatus): boolean {
  return FINAL_STATUSES.has(status)
}

export function orderStatusLabelKey(status: OrderStatus): string {
  return `customer.orders.status.${status}`
}
