/**
 * Что покупатель может сделать со своим заказом и как выглядит его история статусов.
 * Чистые функции без обращения к БД и времени: `now` приходит параметром.
 */
import type { CustomerOrderStatusHistoryEntryDto, OrderStatus } from '@dorutj/contracts'
import type { CustomerOrderDetailRow, CustomerOrderReturnContext } from '@/modules/orders/application/ports/customer-orders-read.port.js'

const MS_PER_HOUR = 3_600_000

/** Стадии, которые не имеют собственной метки времени: показываем их по `updatedAt`, пока заказ в них. */
const DERIVED_TERMINAL_STATUSES: ReadonlySet<OrderStatus> = new Set(['paid_escrow', 'cancelled', 'refunded', 'return_in_progress'])

/**
 * Возврат можно запросить после вручения (`delivered`) внутри окна спора тенанта и если нет
 * незавершённого возврата (`RequestReturnUseCase`, SRS-RET-001/012). Для `picked_up` use case принимает
 * только причины курьерской ветки (`refused_at_door`/`undeliverable`), которые покупателю в форме не
 * предлагаются, поэтому кнопка «Запросить возврат» там была бы тупиком и не показывается.
 */
export function canRequestReturn(
  order: Pick<CustomerOrderDetailRow, 'status' | 'deliveredAt'>,
  context: CustomerOrderReturnContext,
  now: Date,
): boolean {
  if (context.hasActiveReturn) return false
  if (order.status !== 'delivered' || order.deliveredAt === null) return false
  return now.getTime() <= order.deliveredAt.getTime() + context.disputeWindowHours * MS_PER_HOUR
}

/** В БД нет таблицы истории статусов — восстанавливаем достигнутые стадии из меток заказа. */
export function buildStatusHistory(order: CustomerOrderDetailRow): readonly CustomerOrderStatusHistoryEntryDto[] {
  const history: CustomerOrderStatusHistoryEntryDto[] = [
    { status: order.paymentMethod === 'cash_courier' ? 'confirmed' : 'pending_payment', at: order.createdAt.toISOString() },
  ]
  const stamps: readonly (readonly [OrderStatus, Date | null])[] = [
    ['processing', order.processingStartedAt],
    ['picked_up', order.pickedUpAt],
    ['delivered', order.deliveredAt],
  ]
  for (const [status, at] of stamps) {
    if (at !== null) history.push({ status, at: at.toISOString() })
  }
  const reached = history.some((entry) => entry.status === order.status)
  if (!reached && DERIVED_TERMINAL_STATUSES.has(order.status)) {
    history.push({ status: order.status, at: order.updatedAt.toISOString() })
  }
  return history
}
