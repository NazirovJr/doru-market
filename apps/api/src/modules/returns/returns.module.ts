/**
 * NestJS-модуль `returns` (EP-11). Barrel-файл (D-27): правится только добавлением строк.
 *
 * Домен `OrderReturn` чистый и Nest-провайдером не является. `ReturnFinancialOutcomeResolver` — чистая функция,
 * но зарегистрирован провайдером, чтобы DI проверял его резолвинг заранее. `imports: [TenancyModule, SupportModule,
 * AuthModule]`: ни один из них не `@Global()`, а `OrderReturnsController` использует `AuthGuard`/`RolesGuard`
 * (нужен `JWT_SIGNER` из `AuthModule`; регрессию ловит `app.module.spec.ts`). `RETURNS_DELIVERY_PORT` биндится
 * `ReturnsDeliveryFacadeAdapter` поверх `DeliveryFacade`.
 */
import { Module } from '@nestjs/common'
import { TenancyModule } from '@/modules/tenancy/tenancy.module.js'
import { AuthModule } from '@/modules/auth/auth.module.js'
import { SupportModule } from '@/modules/support/support.module.js'
import { ReturnFinancialOutcomeResolver } from './application/policies/return-financial-outcome.policy.js'
import { RequestReturnUseCase } from './application/use-cases/request-return.use-case.js'
import { MarkReturnInTransitUseCase } from './application/use-cases/mark-return-in-transit.use-case.js'
import { ConfirmReturnReceivedUseCase } from './application/use-cases/confirm-return-received.use-case.js'
import { RejectReturnUseCase } from './application/use-cases/reject-return.use-case.js'
import { AdminOverrideReturnUseCase } from './application/use-cases/admin-override-return.use-case.js'
import { RetryReturnTransitUseCase } from './application/use-cases/retry-return-transit.use-case.js'
import { RefundOnReturnResolvedUseCase } from './application/use-cases/refund-on-return-resolved.use-case.js'
import { RefundOnReturnResolvedSubscriber } from './application/use-cases/refund-on-return-resolved.subscriber.js'
import { RefundOnReturnResolvedDomainEventHandler } from './application/use-cases/refund-on-return-resolved.domain-event-handler.js'
import { OrderReturnsReportQueryService } from './application/services/order-returns-report-query.service.js'
import { RETURNS_REPOSITORY_PROVIDER } from './infrastructure/repositories/drizzle-returns.repository.js'
import { RETURNS_UNIT_OF_WORK_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-returns-unit-of-work.adapter.js'
import { RETURNS_OUTBOX_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-returns-outbox.adapter.js'
import { RETURNS_ORDERS_FACADE_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-returns-orders-facade.adapter.js'
import { RETURNS_INVENTORY_FACADE_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-returns-inventory-facade.adapter.js'
import { RETURNS_TENANT_SETTINGS_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-returns-tenant-settings.adapter.js'
import { RETURNS_SUPPORT_FACADE_PROVIDER } from './infrastructure/adapters/returns-support-facade.adapter.js'
import { RETURNS_DELIVERY_FACADE_PROVIDER } from './infrastructure/adapters/returns-delivery-facade.adapter.js'
import { DeliveryModule } from '@/modules/delivery/delivery.module.js'
import { RETURNS_PAYMENTS_PORT } from './application/ports/payments-facade.port.js'
import { PaymentsModule } from '@/modules/payments/payments.module.js'
import { PaymentsFacadeAdapter } from './infrastructure/adapters/payments-facade.adapter.js'
import { OrderReturnsController } from './presentation/order-returns.controller.js'

@Module({
  imports: [TenancyModule, AuthModule, SupportModule, PaymentsModule, DeliveryModule],
  controllers: [OrderReturnsController],
  providers: [
    ReturnFinancialOutcomeResolver,
    RETURNS_REPOSITORY_PROVIDER,
    RETURNS_UNIT_OF_WORK_DRIZZLE_PROVIDER,
    RETURNS_OUTBOX_DRIZZLE_PROVIDER,
    RETURNS_ORDERS_FACADE_DRIZZLE_PROVIDER,
    RETURNS_INVENTORY_FACADE_DRIZZLE_PROVIDER,
    RETURNS_TENANT_SETTINGS_DRIZZLE_PROVIDER,
    RETURNS_SUPPORT_FACADE_PROVIDER,
    // PROCESSED_EVENTS_PORT — теперь общий (common/events, DomainEventsModule, @Global()).
    RETURNS_DELIVERY_FACADE_PROVIDER,
    { provide: RETURNS_PAYMENTS_PORT, useClass: PaymentsFacadeAdapter },
    RequestReturnUseCase,
    MarkReturnInTransitUseCase,
    ConfirmReturnReceivedUseCase,
    RejectReturnUseCase,
    AdminOverrideReturnUseCase,
    RetryReturnTransitUseCase,
    RefundOnReturnResolvedUseCase,
    RefundOnReturnResolvedSubscriber,
    RefundOnReturnResolvedDomainEventHandler,
    OrderReturnsReportQueryService,
  ],
})
// NestJS module marker class: Nest требует класс-носитель декоратора @Module, providers
// регистрируются декоратором, а не телом класса (тот же приём, что modules/payments/orders).
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS module marker class, см. комментарий выше
export class ReturnsModule {}
