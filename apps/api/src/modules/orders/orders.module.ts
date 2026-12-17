/**
 * NestJS-модуль `orders`. Barrel-файл (D-27): правится ТОЛЬКО добавлением строк, перечитать
 * перед правкой.
 *
 * Межмодульные порты (`CATALOG_FACADE_PORT`, `INVENTORY_FACADE_PORT`, `ONBOARDING_FACADE_PORT`,
 * `TENANCY_FACADE_PORT`, `PAYMENT_INVOICE_PORT`, `REFUND_FACADE_PORT`, ...) привязаны к реальным
 * адаптерам в `infrastructure/**` или `useExisting` на реализации `payments`. Исключение без
 * реального модуля — `PRESCRIPTIONS_FACADE_PORT` (`NoVerifiedPrescriptionsFacadeAdapter`: в R1
 * верифицированных рецептов не существует, Rx-позиции исключаются из checkout по SRS-ORD-015).
 *
 * `RetryPaymentUseCase`/`RetryPaymentController` (SRS-PAY-041) живут здесь, а не в `payments`:
 * `orders → payments` уже есть, обратная зависимость замкнула бы ES-цикл (`no-circular` в
 * `arch:check`; `forwardRef` его не убирает).
 */
import { Global, Module } from '@nestjs/common'
import { CART_REPOSITORY_DRIZZLE_PROVIDER } from './infrastructure/repositories/cart.repository.js'
import { CART_HOLD_STORE_REDIS_PROVIDER } from './infrastructure/adapters/redis-cart-hold-store.adapter.js'
import { AddCartItemUseCase } from './application/cart/add-cart-item.use-case.js'
import { UpdateCartItemQuantityUseCase } from './application/cart/update-cart-item-quantity.use-case.js'
import { RemoveCartItemUseCase } from './application/cart/remove-cart-item.use-case.js'
import { SplitCartByPharmacyUseCase } from './application/cart/split-cart-by-pharmacy.use-case.js'
import { AvailabilityCalculator } from './application/cart/availability-calculator.service.js'
import { ExtendCartHoldUseCase } from './application/cart/extend-cart-hold.use-case.js'
import { GetCartUseCase } from './application/cart/get-cart.use-case.js'
import { ORDER_NUMBER_GENERATOR } from '@/shared-kernel/application/ports/order-number-generator.port.js'
import { RedisOrderNumberGeneratorAdapter } from './infrastructure/adapters/redis-order-number-generator.adapter.js'
import { REFUND_FACADE_PORT } from './application/ports/refund-facade.port.js'
import { OrdersFacade } from './application/orders.facade.js'
import { ORDER_PAYMENT_STATUS_PORT } from './application/ports/order-payment-status.port.js'
import { GetOrderPaymentStatusUseCase } from './application/order-lifecycle/get-order-payment-status.use-case.js'
import { ORDERS_FACADE, ORDER_CANCELLATION, PHARMACY_ORDERS_CANCELLATION } from './index.js'
import { CancelOrderUseCase } from './application/order-lifecycle/cancel-order.use-case.js'
// DTJ-227 (checkout) — снимает 4 null-адаптера ниже (D-EP09-19) и добавляет оркестрацию.
import { CatalogModule } from '@/modules/catalog/catalog.module.js'
import { OnboardingModule } from '@/modules/onboarding/onboarding.module.js'
import { PAYMENT_INVOICE_PORT } from './application/ports/payment-invoice.port.js'
// DTJ-241 — снимает NullPaymentInvoiceAdapter (D-27, см. JSDoc блока providers ниже).
// Односторонний импорт (orders → payments, НЕ forwardRef — см. JSDoc блока providers).
import { PaymentsModule } from '@/modules/payments/payments.module.js'
// DTJ-245 — снимает UnimplementedRefundFacadeAdapter (D-27, см. JSDoc блока providers ниже).
import {
  COMMISSION_RATE_RESOLVER,
  OrderPaymentStatusAdapter,
  PaymentInvoiceAdapter,
  RefundFacadeAdapter,
} from '@/modules/payments/index.js'
import { ORDERS_PAYMENTS_FACADE_PORT } from './application/ports/payments-facade.port.js'
// DTJ-241 (SRS-PAY-041) — retry-payment живёт здесь (orders), не в payments, см. JSDoc блока providers.
import { RetryPaymentUseCase } from './application/order-lifecycle/retry-payment.use-case.js'
import { RetryPaymentController } from './presentation/checkout/retry-payment.controller.js'
import { OrderPaymentStatusController } from './presentation/checkout/order-payment-status.controller.js'
import { ORDERS_UNIT_OF_WORK_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-orders-unit-of-work.adapter.js'
import { ORDERS_OUTBOX_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-orders-outbox.adapter.js'
import { CATALOG_FACADE_PORT_PROVIDER } from './infrastructure/adapters/catalog-facade.adapter.js'
import { ONBOARDING_FACADE_PORT_PROVIDER } from './infrastructure/adapters/onboarding-facade.adapter.js'
import { INVENTORY_FACADE_PORT_PROVIDER } from './infrastructure/adapters/inventory-facade.adapter.js'
import { ORDER_REPOSITORY_DRIZZLE_PROVIDER } from './infrastructure/repositories/order.repository.js'
import { IDEMPOTENCY_ATTEMPT_ADAPTER_PROVIDER } from './infrastructure/adapters/idempotency-attempt.adapter.js'
import { CheckoutUseCase } from './application/checkout/checkout.use-case.js'
// DTJ-226 (REST-вход в корзину + merge гостевой корзины) — см. JSDoc блока providers ниже.
import { CART_IDENTITY_REPOSITORY_DRIZZLE_PROVIDER } from './infrastructure/repositories/drizzle-cart-identity.repository.js'
import { ResolveOrCreateCartUseCase } from './application/cart/resolve-or-create-cart.use-case.js'
import { MergeGuestCartUseCase } from './application/cart/merge-guest-cart.use-case.js'
import { CartIdentityGuard } from './presentation/cart/guards/cart-identity.guard.js'
import { CartController } from './presentation/cart/cart.controller.js'
import { AuthModule } from '@/modules/auth/auth.module.js'
// Расчёт стоимости, адрес/COD/способ оплаты, Rx-исключение (DTJ-228/229/230).
import { DELIVERY_FACADE_PORT } from './application/ports/delivery-facade.port.js'
import { NoVerifiedPrescriptionsFacadeAdapter } from './infrastructure/adapters/no-verified-prescriptions-facade.adapter.js'
import { PRESCRIPTIONS_FACADE_PORT } from './application/ports/prescriptions-facade.port.js'
import { TenancyModule } from '@/modules/tenancy/tenancy.module.js'
import { DeliveryModule } from '@/modules/delivery/delivery.module.js'
import { DeliveryFacadeAdapter } from './infrastructure/adapters/delivery-facade.adapter.js'
import { TENANCY_FACADE_PORT_PROVIDER } from './infrastructure/adapters/tenancy-facade.adapter.js'
import { USER_ADDRESS_FACADE_PORT_PROVIDER } from './infrastructure/adapters/user-address-facade.adapter.js'
import { CalculateOrderCostService } from './application/checkout/calculate-order-cost.service.js'
import { ResolveBillingStrategyService } from './application/checkout/resolve-billing-strategy.service.js'
import { ResolveDeliveryAddressService } from './application/checkout/resolve-delivery-address.service.js'
import { ExcludeUnverifiedRxItemsService } from './application/checkout/exclude-unverified-rx-items.service.js'
import { CodPolicyService } from './application/policies/cod-policy.service.js'
import { PaymentMethodEnabledPolicyService } from './application/policies/payment-method-enabled-policy.service.js'
// DTJ-231 (гонки/дрейф цены/двойной клик, SRS-ORD-023) — DetectPriceDriftService, подключён в
// CheckoutUseCase (см. JSDoc use case'а). Идемпотентность/гонка за остаток уже покрыты
// существующей проводкой (IDEMPOTENCY_ATTEMPT_ADAPTER_PROVIDER/INVENTORY_FACADE_PORT_PROVIDER
// выше) — новых провайдеров под них не требуется.
import { DetectPriceDriftService } from './application/checkout/detect-price-drift.service.js'
// DTJ-233 (REST-эндпоинты checkout) — CheckoutController: POST /orders, POST /orders/:id/cancel.
// Использует ТОЛЬКО уже забинженные провайдеры
// (CheckoutUseCase/CancelOrderUseCase — уже в providers[] ниже, USERS_REPOSITORY — экспортирован
// AuthModule, уже в imports[] ниже) — новых провайдеров эта правка не добавляет.
import { CheckoutController } from './presentation/checkout/checkout.controller.js'
import { ListMyOrdersUseCase } from './application/customer-orders/list-my-orders.use-case.js'
import { GetMyOrderUseCase } from './application/customer-orders/get-my-order.use-case.js'
import { CUSTOMER_ORDERS_READ_REPOSITORY_PROVIDER } from './infrastructure/repositories/customer-orders-read.repository.js'
import { CustomerOrdersController } from './presentation/customer/customer-orders.controller.js'
// DTJ-253/254 (EP-10) — мост apps/worker → apps/api для системной отмены заказа по таймауту
// (см. JSDoc `system-cancel-order.use-case.ts` «МОСТ МЕЖДУ ПРОЦЕССАМИ»). Новые файлы,
// providers/controllers дополнены строками — существующие не тронуты (D-27).
import { SystemCancelOrderUseCase } from './application/order-lifecycle/system-cancel-order.use-case.js'
import { CancelPharmacyIncompleteOrdersUseCase } from './application/order-lifecycle/cancel-pharmacy-incomplete-orders.use-case.js'
import { OrderCancellationService } from './application/order-lifecycle/order-cancellation.service.js'
import { RefundOnOrderCancelledDomainEventHandler } from './application/order-lifecycle/refund-on-order-cancelled.domain-event-handler.js'
import { InternalServiceGuard } from './presentation/internal/internal-service.guard.js'
import { SystemCancelOrderController } from './presentation/internal/system-cancel-order.controller.js'
// DTJ-301 (EP-12, модуль 24 «Терминал фармацевта») — очередь/accept/reclaim. Новых портов не
// требует за пределами уже забинженных (ORDER_REPOSITORY_PORT/ORDERS_UNIT_OF_WORK/ORDERS_OUTBOX/
// INVENTORY_FACADE_PORT/TENANCY_FACADE_PORT — все уже провайдятся выше DTJ-227/228/229).
import { GetOrderQueueUseCase } from './application/pharmacy-terminal/get-order-queue.use-case.js'
import { AcceptOrderUseCase } from './application/pharmacy-terminal/accept-order.use-case.js'
import { ReclaimOrderUseCase } from './application/pharmacy-terminal/reclaim-order.use-case.js'
// GetOrderDetailUseCase (`GET /orders/:id`) — те же порты, что уже забинжены (ORDER_REPOSITORY_PORT/CATALOG_FACADE_PORT).
import { GetOrderDetailUseCase } from './application/pharmacy-terminal/get-order-detail.use-case.js'
import { PharmacyTerminalQueueController } from './presentation/pharmacy-terminal/pharmacy-terminal-queue.controller.js'
// DTJ-302 (EP-12, терминал фармацевта §A.3) — ScanOrderItemUseCase +
// PharmacyTerminalItemsController (`POST /orders/:id/items/:itemId/scan`). Использует ТОЛЬКО уже
// забинженные провайдеры (ORDER_REPOSITORY_DRIZZLE_PROVIDER/ORDERS_UNIT_OF_WORK_DRIZZLE_PROVIDER/
// CATALOG_FACADE_PORT_PROVIDER/INVENTORY_FACADE_PORT_PROVIDER — все уже в providers[] ниже) + CLOCK
// (`SharedKernelModule`, `@Global()` — уже резолвится без локальной регистрации, тот же приём,
// что `CancelOrderUseCase` выше — ни один провайдер CLOCK в этом файле не заведён, и не нужен).
import { ScanOrderItemUseCase } from './application/pharmacy-terminal/scan-order-item.use-case.js'
import { PharmacyTerminalItemsController } from './presentation/pharmacy-terminal/pharmacy-terminal-items.controller.js'
// DTJ-303 (EP-12, терминал фармацевта §A.4) — ReportItemIssueUseCase, дописывает второй метод
// (`report-issue`) в УЖЕ созданный DTJ-302 `PharmacyTerminalItemsController` (`presentation/
// pharmacy-terminal/pharmacy-terminal-items.controller.ts`, тот же файл, второй провайдер в
// конструкторе). Использует ТОЛЬКО уже забинженные провайдеры (ORDER_REPOSITORY_DRIZZLE_PROVIDER/
// ORDERS_UNIT_OF_WORK_DRIZZLE_PROVIDER/INVENTORY_FACADE_PORT_PROVIDER — все уже в providers[]
// ниже) + PINO_LOGGER (`LoggerModule`, `@Global()` — тот же приём, что `CancelOrderUseCase`).
import { ReportItemIssueUseCase } from './application/pharmacy-terminal/report-item-issue.use-case.js'
// DTJ-304 (EP-12, терминал фармацевта §A.4) — ProposePartialFulfillmentUseCase/
// ResolvePartialFulfillmentUseCase + PartialFulfillmentController (клиентский propose) +
// PartialFulfillmentTimeoutController (мост apps/worker → apps/api для BullMQ-таймаута, см.
// JSDoc PartialFulfillmentTimeoutProcessor «DISPUTED»). Новые провайдеры сверх уже забинженных
// DTJ-227/228/301/303 (см. их комментарии выше): PARTIAL_FULFILLMENT_REQUEST_REPOSITORY (порт+
// Drizzle-репозиторий, необходимое расширение — DTJ-300 завела только схему, см. JSDoc порта) и
// PARTIAL_FULFILLMENT_TIMEOUT_QUEUE (BullMQ-producer, необходимое расширение). CATALOG_FACADE_PORT/
// TENANCY_FACADE_PORT/INVENTORY_FACADE_PORT/REFUND_FACADE_PORT — уже забинжены выше.
import { PARTIAL_FULFILLMENT_REQUEST_REPOSITORY_DRIZZLE_PROVIDER } from './infrastructure/repositories/partial-fulfillment-request.repository.js'
import { PARTIAL_FULFILLMENT_TIMEOUT_QUEUE_PROVIDER } from './infrastructure/jobs/partial-fulfillment-timeout.processor.js'
import { ProposePartialFulfillmentUseCase } from './application/pharmacy-terminal/propose-partial-fulfillment.use-case.js'
import { ResolvePartialFulfillmentUseCase } from './application/pharmacy-terminal/resolve-partial-fulfillment.use-case.js'
import { PartialFulfillmentController } from './presentation/pharmacy-terminal/partial-fulfillment.controller.js'
import { PartialFulfillmentTimeoutController } from './presentation/internal/partial-fulfillment-timeout.controller.js'
// DTJ-305 (EP-12, терминал фармацевта §A.5) — CompletePickingUseCase + CompletePickingController
// (`POST /orders/:id/complete-picking`). Новых провайдеров сверх уже забинженных DTJ-227/301/304
// (см. их комментарии выше) не требует — `OTP_GENERATOR`/`OTP_CODES_REPOSITORY` резолвятся из
// уже импортированного `AuthModule` (см. `imports:` ниже, экспортированы `auth.module.ts`), тот
// же приём межмодульного потребления, что `JWT_SIGNER` в `CartIdentityGuard`.
// `PARTIAL_FULFILLMENT_REQUEST_REPOSITORY` получил новый метод порта (`findLatestByOrderId`,
// см. её JSDoc) — необходимое расширение, тот же класс решения, что `InventoryFacadePort.
// getStockQuantity`/`reserveForOrder` (DTJ-224/302).
import { CompletePickingUseCase } from './application/pharmacy-terminal/complete-picking.use-case.js'
import { CompletePickingController } from './presentation/pharmacy-terminal/complete-picking.controller.js'

// DTJ-306 (EP-12, терминал фармацевта §A.5) — GetHandoverOtpUseCase/RegenerateHandoverOtpUseCase +
// HandoverOtpController (`GET .../handover-otp`, `POST .../handover-otp/regenerate`). Новых
// провайдеров сверх уже забинженных DTJ-227/301/304/305 не требует — `AUDIT_LOG_PORT` резолвится
// из `@Global()` `AuditLogModule` (DTJ-374, без явного import), `OTP_GENERATOR`/`OTP_CODES_REPOSITORY`
// — из уже импортированного `AuthModule`, тот же приём, что `CompletePickingUseCase` выше.
import { GetHandoverOtpUseCase } from './application/pharmacy-terminal/get-handover-otp.use-case.js'
import { RegenerateHandoverOtpUseCase } from './application/pharmacy-terminal/regenerate-handover-otp.use-case.js'
import { VerifyHandoverOtpUseCase } from './application/pharmacy-terminal/verify-handover-otp.use-case.js'
import { HandoverOtpController } from './presentation/pharmacy-terminal/handover-otp.controller.js'

// DTJ-307 (EP-12, SLA сборки) — мягкое нарушение SLA: internal-эндпоинт для apps/worker.
import { ReportPickingSlaBreachUseCase } from './application/pharmacy-terminal/report-picking-sla-breach.use-case.js'
import { PickingSlaBreachController } from './presentation/internal/picking-sla-breach.controller.js'
// DTJ-307 (EP-12, SLA сборки) — постановка мягкого и жёсткого watchdog-джоба при accept.
import { ScheduleSlaWatchdogUseCase } from './application/pharmacy-terminal/schedule-sla-watchdog.use-case.js'
import { SLA_WATCHDOG_QUEUE_PROVIDER } from './infrastructure/jobs/sla-watchdog.processor.js'
// DTJ-380 (SRS-ADM-068/069) — order_placed из CheckoutUseCase, orders → analytics ТОЛЬКО через порт.
import { AnalyticsModule } from '@/modules/analytics/index.js'
import { ANALYTICS_FACADE_PORT_PROVIDER } from './infrastructure/adapters/analytics-facade.adapter.js'
import { RecordOrdersPlacedService } from './application/checkout/record-orders-placed.service.js'
import { LoadCheckoutItemsService } from './application/checkout/load-checkout-items.service.js'
import { BuildCheckoutGroupsService } from './application/checkout/build-checkout-groups.service.js'
import { PrepareCheckoutService } from './application/checkout/prepare-checkout.service.js'
import { ClearOrderedCartItemsService } from './application/checkout/clear-ordered-cart-items.service.js'

/**
 * **РЕШЕНО (DTJ-242).** `@Global()` — добавлено ЗДЕСЬ, не правкой `payments.module.ts` под
 * `imports: [OrdersModule]`. `HandlePaymentWebhookUseCase`/`OrdersFacadeAdapter` (DTJ-242,
 * `payments`) — ПЕРВЫЙ реальный потребитель `ORDERS_FACADE` за пределами `orders`,
 * предусмотренный ЗАРАНЕЕ (см. JSDoc `OrdersFacade` выше: «единственная точка, через которую
 * ДРУГИЕ модули — payments DTJ-242/244/245/253/254 — читают/меняют заказы»). Буквальный
 * `imports: [OrdersModule]` в `payments.module.ts` дал бы СТАТИЧЕСКИЙ ES-импорт-цикл на уровне
 * файлов: `orders.module.ts` УЖЕ импортирует `PaymentsModule` (строкой выше, DTJ-227/241,
 * `orders → payments`), обратный импорт `payments.module.ts → orders.module.ts` замкнул бы
 * цикл `orders.module.ts → payments.module.ts → orders.module.ts` — тот же класс нарушения,
 * что `dependency-cruiser` (`no-circular`) уже поймал бы у `RetryPaymentUseCase` (см. абзац
 * «РЕШЕНО (DTJ-241)» выше), и `forwardRef()` его НЕ убирает (только DI-резолвинг Nest, не
 * ES-граф импортов, см. тот же абзац). Решение DTJ-241 (перенос кода В `orders`) здесь
 * неприменимо буквально — `HandlePaymentWebhookUseCase` СТРУКТУРНО принадлежит `payments`
 * (SRS-PAY-018: категорический запрет — единственный код, легально вызывающий
 * `markPaidEscrow`/`EscrowLedger.recordHold`, живёт в `payments`, не в `orders`).
 *
 * `@Global()` разрывает цикл БЕЗ единого нового `import`: `payments/infrastructure/adapters/
 * orders-facade.adapter.ts` импортирует ТОЛЬКО `@/modules/orders/index.js` (публичный фасад,
 * `orders.facade.ts`/`payment-invoice.port.ts` — ни один не импортирует `payments` НИ прямо,
 * НИ транзитивно, проверено `grep -rn "modules/payments" src/modules/orders` перед этой
 * правкой — ноль совпадений вне JSDoc-комментариев), НЕ `orders.module.ts` — файл с реальным
 * `imports: [...PaymentsModule]`. `AppModule` уже импортирует ОБА модуля напрямую (корень
 * графа) — `@Global()` лишь снимает требование Nest «провайдер виден только модулям, явно
 * перечислившим поставщика в `imports`» для токенов, УЖЕ являющихся публичным фасадом
 * (`ORDERS_FACADE`/`OrdersFacade`, `exports:` ниже) — не расширяет то, что чужие модули МОГУТ
 * читать, только снимает механическое требование дублировать `imports: [OrdersModule]` в
 * каждом будущем потребителе фасада (EP-11..EP-15 по этому же JSDoc).
 */
@Global()
@Module({
  // CatalogModule/OnboardingModule — DTJ-227: CheckoutUseCase — первый межмодульный DI-потребитель
  // `CATALOG_FACADE`/`OnboardingFacade` за пределами `orders` (оба экспортированы своими модулями).
  // AuthModule — DTJ-226: CartIdentityGuard инжектит JWT_SIGNER (экспортирован auth.module.ts),
  // чтобы верифицировать ОПЦИОНАЛЬНЫЙ Bearer на /api/v1/cart (аутентифицированный customer ИЛИ гость).
  // TenancyModule — DTJ-228/229: `TenancyFacadeAdapter` инжектит TENANT_SETTINGS_REPOSITORY
  // (экспортирован tenancy.module.ts) для `getCodLimitDiram`.
  imports: [
    CatalogModule,
    OnboardingModule,
    AuthModule,
    TenancyModule,
    PaymentsModule,
    DeliveryModule,
    AnalyticsModule,
  ],
  controllers: [
    CartController,
    CheckoutController,
    RetryPaymentController,
    OrderPaymentStatusController,
    SystemCancelOrderController,
    PharmacyTerminalQueueController,
    PharmacyTerminalItemsController,
    PartialFulfillmentController,
    PartialFulfillmentTimeoutController,
    CompletePickingController,
    HandoverOtpController,
    PickingSlaBreachController,
    CustomerOrdersController,
  ],
  providers: [
    ListMyOrdersUseCase,
    GetMyOrderUseCase,
    CUSTOMER_ORDERS_READ_REPOSITORY_PROVIDER,
    CART_REPOSITORY_DRIZZLE_PROVIDER,
    CATALOG_FACADE_PORT_PROVIDER,
    INVENTORY_FACADE_PORT_PROVIDER,
    ONBOARDING_FACADE_PORT_PROVIDER,
    CART_HOLD_STORE_REDIS_PROVIDER,
    AddCartItemUseCase,
    UpdateCartItemQuantityUseCase,
    RemoveCartItemUseCase,
    SplitCartByPharmacyUseCase,
    AvailabilityCalculator,
    ExtendCartHoldUseCase,
    GetCartUseCase,
    { provide: ORDER_NUMBER_GENERATOR, useClass: RedisOrderNumberGeneratorAdapter },
    ORDER_REPOSITORY_DRIZZLE_PROVIDER,
    // DTJ-245 — RefundFacadeAdapter (payments-модуль, ре-экспорт `payments/index.js`) заменяет
    // UnimplementedRefundFacadeAdapter (см. JSDoc блока providers выше).
    { provide: REFUND_FACADE_PORT, useExisting: RefundFacadeAdapter },
    { provide: PAYMENT_INVOICE_PORT, useExisting: PaymentInvoiceAdapter },
    { provide: ORDER_PAYMENT_STATUS_PORT, useExisting: OrderPaymentStatusAdapter },
    GetOrderPaymentStatusUseCase,
    ORDERS_UNIT_OF_WORK_DRIZZLE_PROVIDER,
    ORDERS_OUTBOX_DRIZZLE_PROVIDER,
    IDEMPOTENCY_ATTEMPT_ADAPTER_PROVIDER,
    CheckoutUseCase,
    { provide: ORDERS_FACADE, useClass: OrdersFacade },
    OrdersFacade,
    CancelOrderUseCase,
    // DTJ-226 — резолвинг/создание корзины (D-EP09-22) + merge гостевой корзины (SRS-ORD-020).
    CART_IDENTITY_REPOSITORY_DRIZZLE_PROVIDER,
    ResolveOrCreateCartUseCase,
    MergeGuestCartUseCase,
    CartIdentityGuard,
    // DTJ-228/229/230 — расчёт стоимости checkout, снэпшот billing_strategy, адрес/COD/способ
    // оплаты, Rx-исключение.
    TENANCY_FACADE_PORT_PROVIDER,
    { provide: ORDERS_PAYMENTS_FACADE_PORT, useExisting: COMMISSION_RATE_RESOLVER },
    USER_ADDRESS_FACADE_PORT_PROVIDER,
    DeliveryFacadeAdapter,
    { provide: DELIVERY_FACADE_PORT, useClass: DeliveryFacadeAdapter },
    { provide: PRESCRIPTIONS_FACADE_PORT, useClass: NoVerifiedPrescriptionsFacadeAdapter },
    CalculateOrderCostService,
    ResolveBillingStrategyService,
    ResolveDeliveryAddressService,
    ExcludeUnverifiedRxItemsService,
    CodPolicyService,
    PaymentMethodEnabledPolicyService,
    // DTJ-231 — сверка ожидаемой суммы по группам, expectedTotalDiramByPharmacy (см. импорт выше).
    DetectPriceDriftService,
    // DTJ-241 (SRS-PAY-041) — retry-payment (см. JSDoc блока providers, начало файла).
    RetryPaymentUseCase,
    // DTJ-253/254 (EP-10) — SystemCancelOrderUseCase переиспользует ТЕ ЖЕ провайдеры выше
    // (OrdersFacade/INVENTORY_FACADE_PORT/REFUND_FACADE_PORT/CLOCK), новых DI-токенов не требует.
    SystemCancelOrderUseCase,
    OrderCancellationService,
    { provide: ORDER_CANCELLATION, useExisting: OrderCancellationService },
    RefundOnOrderCancelledDomainEventHandler,
    CancelPharmacyIncompleteOrdersUseCase,
    { provide: PHARMACY_ORDERS_CANCELLATION, useExisting: CancelPharmacyIncompleteOrdersUseCase },
    InternalServiceGuard,
    // DTJ-301 (EP-12, модуль 24) — очередь/accept/reclaim терминала фармацевта (см. JSDoc импортов выше).
    GetOrderQueueUseCase,
    AcceptOrderUseCase,
    ReclaimOrderUseCase,
    GetOrderDetailUseCase,
    // DTJ-302 (EP-12, терминал фармацевта §A.3, см. JSDoc импортов выше).
    ScanOrderItemUseCase,
    // DTJ-303 (EP-12, терминал фармацевта §A.4, см. JSDoc импортов выше).
    ReportItemIssueUseCase,
    // DTJ-304 (EP-12, терминал фармацевта §A.4, см. JSDoc импортов выше).
    PARTIAL_FULFILLMENT_REQUEST_REPOSITORY_DRIZZLE_PROVIDER,
    PARTIAL_FULFILLMENT_TIMEOUT_QUEUE_PROVIDER,
    ProposePartialFulfillmentUseCase,
    ResolvePartialFulfillmentUseCase,
    // DTJ-305 (EP-12, терминал фармацевта §A.5, см. JSDoc импортов выше).
    CompletePickingUseCase,
    // DTJ-306 (EP-12, терминал фармацевта §A.5, см. JSDoc импортов выше).
    GetHandoverOtpUseCase,
    RegenerateHandoverOtpUseCase,
    VerifyHandoverOtpUseCase,
    // DTJ-307 (EP-12, SLA сборки, см. JSDoc импортов выше).
    ReportPickingSlaBreachUseCase,
    SLA_WATCHDOG_QUEUE_PROVIDER,
    ScheduleSlaWatchdogUseCase,
    // DTJ-380 — order_placed + реализованная экономия (см. JSDoc импорта выше).
    ANALYTICS_FACADE_PORT_PROVIDER,
    RecordOrdersPlacedService,
    ClearOrderedCartItemsService,
    PrepareCheckoutService,
    LoadCheckoutItemsService,
    BuildCheckoutGroupsService,
  ],
  // DTJ-226 (правка приёмки CTO, правило 2 AGENTS.md): без `exports` `OrdersFacade`/
  // `ORDERS_FACADE` были написаны, но физически недостижимы через `imports: [OrdersModule]` —
  // ticket выводит фактический hook в `auth`-flow за периметр DTJ-226, но обязывает сделать
  // `mergeGuestCart` вызываемым («его регистрация в OrdersFacade, если требуется экспорт для
  // вызова из auth»). Оба токена — единственный легальный межмодульный путь (`02-CLEAN-
  // ARCHITECTURE-AND-CODE.md` §1.2), тот же приём, что `exports: [OnboardingFacade]` в
  // `onboarding.module.ts`.
  exports: [ORDERS_FACADE, OrdersFacade, PHARMACY_ORDERS_CANCELLATION, ORDER_CANCELLATION],
})
// NestJS module marker class: Nest требует класс-носитель декоратора @Module, providers
// регистрируются декоратором, а не телом класса — правило ниже не ловит реальную проблему,
// только фреймворковую конвенцию (тот же приём, что был в исходном скаффолде DTJ-220).
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS module marker class, см. комментарий выше
export class OrdersModule {}
