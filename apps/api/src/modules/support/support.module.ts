/**
 * NestJS-модуль `support` (EP-14). Barrel-файл (D-27): правится только добавлением строк.
 *
 * `SUPPORT_FACADE` (`index.ts`) биндится `useFactory`, оборачивающим use case'ы `CreateSupportTicketUseCase`,
 * `CreateAutoSupportTicketUseCase` и `EscalateTicketPriorityUseCase` (тот же приём, что `PAYMENTS_FACADE`);
 * поэтому он объявлен ПОСЛЕ них. `EscalateTicketPriorityController` (internal-мост `apps/worker → apps/api`)
 * вызывает use case только через фасад. `SupportTicketsController` использует `AuthGuard`/`RolesGuard`, отсюда
 * `imports: [AuthModule]`.
 *
 * Модуль `disputes` (`order_disputes`, `dispute_status_history`) здесь не заводится: таблицы есть в
 * `db/schema/support.ts`, домен поверх них — R3-3 за флагом `disputes_workflow_enabled` (D-EP11-6).
 */
import { Module } from '@nestjs/common'
import { AuthModule } from '@/modules/auth/index.js'
import { CreateSupportTicketUseCase } from './application/use-cases/create-support-ticket.use-case.js'
import { CreateAutoSupportTicketUseCase } from './application/use-cases/create-auto-support-ticket.use-case.js'
import { EscalateTicketPriorityUseCase } from './application/use-cases/escalate-ticket-priority.use-case.js'
import { ListSupportTicketsUseCase } from './application/use-cases/list-support-tickets.use-case.js'
import { GetSupportTicketUseCase } from './application/use-cases/get-support-ticket.use-case.js'
import { AddSupportTicketMessageUseCase } from './application/use-cases/add-support-ticket-message.use-case.js'
import { ChangeSupportTicketStatusUseCase } from './application/use-cases/change-support-ticket-status.use-case.js'
import { SUPPORT_TICKETS_REPOSITORY_PROVIDER } from './infrastructure/repositories/drizzle-support-tickets.repository.js'
import { SUPPORT_ORDERS_FACADE_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-support-orders-facade.adapter.js'
import { SUPPORT_TENANT_SETTINGS_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-support-tenant-settings.adapter.js'
import { SUPPORT_UNIT_OF_WORK_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-support-unit-of-work.adapter.js'
import { SUPPORT_OUTBOX_DRIZZLE_PROVIDER } from './infrastructure/adapters/drizzle-support-outbox.adapter.js'
import { EscalateTicketPriorityController } from './presentation/internal/escalate-ticket-priority.controller.js'
import { SupportTicketsController } from './presentation/support-tickets.controller.js'
import { SUPPORT_FACADE, type SupportFacade } from './index.js'

@Module({
  imports: [AuthModule],
  controllers: [EscalateTicketPriorityController, SupportTicketsController],
  providers: [
    SUPPORT_TICKETS_REPOSITORY_PROVIDER,
    SUPPORT_ORDERS_FACADE_DRIZZLE_PROVIDER,
    SUPPORT_TENANT_SETTINGS_DRIZZLE_PROVIDER,
    SUPPORT_UNIT_OF_WORK_DRIZZLE_PROVIDER,
    SUPPORT_OUTBOX_DRIZZLE_PROVIDER,
    CreateSupportTicketUseCase,
    CreateAutoSupportTicketUseCase,
    EscalateTicketPriorityUseCase,
    // DTJ-282 — см. JSDoc блока providers выше.
    ListSupportTicketsUseCase,
    GetSupportTicketUseCase,
    AddSupportTicketMessageUseCase,
    ChangeSupportTicketStatusUseCase,
    // DTJ-281 — см. JSDoc блока providers выше.
    {
      provide: SUPPORT_FACADE,
      useFactory: (
        createTicket: CreateSupportTicketUseCase,
        createAutoTicket: CreateAutoSupportTicketUseCase,
        escalatePriority: EscalateTicketPriorityUseCase,
      ): SupportFacade => ({
        createTicket: (input) => createTicket.execute(input),
        createAutoTicket: (input) => createAutoTicket.execute(input),
        escalateTicketPriority: (ticketId) => escalatePriority.execute({ ticketId }),
      }),
      inject: [CreateSupportTicketUseCase, CreateAutoSupportTicketUseCase, EscalateTicketPriorityUseCase],
    },
  ],
  // DTJ-273 — `SUPPORT_FACADE` виден `ReturnsModule` через `imports: [SupportModule]` (её module-local,
  // НЕ `@Global()` — единственный сегодняшний межмодульный потребитель, тот же явный приём, что
  // `TenancyModule`/`PaymentsModule` в `orders.module.ts`, не расширение видимости молча).
  exports: [SUPPORT_FACADE],
})
// NestJS module marker class: Nest требует класс-носитель декоратора @Module, providers
// регистрируются декоратором, а не телом класса (тот же приём, что modules/payments/orders).
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS module marker class, см. комментарий выше
export class SupportModule {}
