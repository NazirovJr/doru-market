/**
 * Порт `OrderPaymentStatusPort` — состояние банковского счёта заказа для `GET /orders/:id/payment-status`.
 * Реализует модуль `payments` (читает `payment_operations`); `orders` не знает таблицу и провайдера.
 * Данные — только из локальной БД: `PaymentProvider.getStatus()` предназначен для реконсиляции, не для
 * смены или отображения статуса (SRS-PAY-002).
 */

/** DI-токен для провайдера `OrderPaymentStatusPort`. */
export const ORDER_PAYMENT_STATUS_PORT = Symbol.for('@dorutj/orders/order-payment-status')

export interface OrderPaymentInvoiceRecord {
  readonly providerRef: string
  readonly qrPayload: string
  readonly expiresAt: Date
}

export interface OrderPaymentOperationsSnapshot {
  /** Последний выставленный счёт (`create_bill`) с полными данными, либо `null`. */
  readonly invoice: OrderPaymentInvoiceRecord | null
  /** Есть успешная `payment_confirmed`-операция (подписанный вебхук банка). */
  readonly isPaymentConfirmed: boolean
  /** Есть `payment_failed`-операция банка. */
  readonly isPaymentFailed: boolean
}

export interface OrderPaymentStatusPort {
  getOperationsSnapshot(orderId: string): Promise<OrderPaymentOperationsSnapshot>
}
