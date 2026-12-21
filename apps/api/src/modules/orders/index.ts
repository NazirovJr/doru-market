/**
 * Публичный фасад модуля `orders` (EP-09, DTJ-220, наполнен DTJ-222).
 *
 * `docs/architecture/clean-architecture.md` §1.2: единственный легальный путь межмодульного
 * взаимодействия для чужих bounded contexts (EP-10..EP-14 читают заказы ТОЛЬКО отсюда).
 * Импорт `modules/orders/domain|application|infrastructure|presentation` напрямую —
 * блокирующее нарушение (`dependency-cruiser`, `no-cross-module-deep-import`).
 *
 * `OrdersFacade` (класс+методы) реализован в `application/orders.facade.ts` (DTJ-222,
 * `files_owned`) — здесь только ре-экспорт типа + DI-токен, тот же приём, что
 * `modules/catalog/index.ts` (`CATALOG_FACADE`).
 */
export type { OrdersFacade, DeliverySnapshot } from './application/orders.facade.js'

/** DI-токен для провайдера `OrdersFacade` (`{ provide: ORDERS_FACADE, useClass: OrdersFacade }`, DTJ-222). */
export const ORDERS_FACADE = Symbol.for('@dorutj/orders/orders-facade')

/**
 * `PaymentInvoicePort` (DTJ-220, реализуется `payments`-модулем — DTJ-241, `PaymentInvoiceAdapter`).
 * Ре-экспорт токена + типов через фасад (`02` §1.2) — без этого `payments/infrastructure/
 * adapters/payment-invoice.adapter.ts` был бы вынужден импортировать `orders/application/
 * ports/payment-invoice.port.ts` напрямую (`no-cross-module-deep-import`, depcruise).
 * Контракт зафиксирован потребителем (`CheckoutUseCase`) и не меняется этим ре-экспортом
 * (решение D-EP09-17, `docs/history/briefs/ep09-cto-brief.md`).
 */
export {
  PAYMENT_INVOICE_PORT,
  type PaymentInvoicePort,
  type CreateInvoiceCommand as PaymentInvoiceCreateCommand,
  type InvoiceRef as PaymentInvoiceRef,
  type PaymentInvoiceError,
} from './application/ports/payment-invoice.port.js'

/**
 * `OrderPaymentStatusPort` — реализуется `payments`-модулем (`OrderPaymentStatusAdapter`), читается
 * `GET /orders/:id/payment-status`. Ре-экспорт по той же причине, что `PAYMENT_INVOICE_PORT`.
 */
export {
  ORDER_PAYMENT_STATUS_PORT,
  type OrderPaymentStatusPort,
  type OrderPaymentOperationsSnapshot,
  type OrderPaymentInvoiceRecord,
} from './application/ports/order-payment-status.port.js'

/**
 * `RefundFacadePort` (DTJ-232, EP-09; реализуется `payments`-модулем — DTJ-245,
 * `RefundFacadeAdapter`). Ре-экспорт токена + типов через фасад (`02` §1.2) — тот же приём,
 * что `PAYMENT_INVOICE_PORT` выше: без этого `payments/infrastructure/adapters/
 * refund-facade.adapter.ts` был бы вынужден импортировать `orders/application/ports/
 * refund-facade.port.ts`/`orders/domain/order-domain-event.ts` напрямую
 * (`no-cross-module-deep-import`, depcruise).
 */
export {
  REFUND_FACADE_PORT,
  type RefundFacadePort,
  type RefundError,
  type PartialFulfillmentRefundCommand,
} from './application/ports/refund-facade.port.js'
export { type OrderCancelReason } from './domain/order-domain-event.js'

/** Узкий порт массовой отмены незавершённых заказов аптеки (потребитель — `onboarding`, приостановка аптеки). */
export const PHARMACY_ORDERS_CANCELLATION = Symbol.for('@dorutj/orders/pharmacy-orders-cancellation')
export type {
  CancelPharmacyIncompleteOrdersUseCase as PharmacyOrdersCancellation,
  CancelPharmacyIncompleteOrdersResult as PharmacyOrdersCancellationResult,
  CancelPharmacyOrdersScope as PharmacyOrdersCancellationScope,
} from './application/order-lifecycle/cancel-pharmacy-incomplete-orders.use-case.js'

export const ORDER_CANCELLATION = Symbol.for('@dorutj/orders/order-cancellation')
export type { OrderCancellationService as OrderCancellation } from './application/order-lifecycle/order-cancellation.service.js'
