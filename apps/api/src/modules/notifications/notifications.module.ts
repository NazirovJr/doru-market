/**
 * NestJS-модуль `notifications`. Barrel-файл (D-27): правится только добавлением строк.
 *
 * Контекст application-уровня без богатого домена (`NotificationJob`, `10-domain-model.md`); провайдеры по каналу
 * (`NotifyProviderPort`): `NOTIFY_PROVIDER_TELEGRAM` и `NOTIFY_PROVIDER_IN_APP`. `NOTIFY_PROVIDER_SMS`/`NOTIFY_PROVIDER_PUSH`
 * не забинжены: `auth.SmsProviderPort.sendOtp` OTP-специфичен и несовместим с generic `send(userId, channel, message)`,
 * а generic push-провайдера в кодовой базе нет. Привязка — одна строка в `providers`, когда появится
 * generic-метод отправки в `auth` и реальный push-провайдер.
 *
 * `IDENTITY_FACADE_PORT`/`NOTIFICATIONS_REPOSITORY_PORT` — узкие порты обоих провайдеров. `imports: [AuthModule]` —
 * именно модуль, не barrel, чтобы не создать цикл `module → barrel → module`; `USERS_REPOSITORY` берётся из
 * `@/modules/auth/index.js` в адаптере. Консьюмер `OutboxToNotificationsConsumer` — обработчик общего роутера
 * `common/events`, собственного `Worker` не держит.
 */
import { Module } from '@nestjs/common'
import { AuthModule } from '@/modules/auth/auth.module.js'
import { TenancyModule } from '@/modules/tenancy/tenancy.module.js'
import { IDENTITY_FACADE_PORT } from './application/ports/identity-facade.port.js'
import { NOTIFICATIONS_REPOSITORY_PORT } from './application/ports/notifications-repository.port.js'
import { NOTIFY_PROVIDER_IN_APP, NOTIFY_PROVIDER_TELEGRAM } from './application/ports/notify-provider.port.js'
import { NOTIFICATION_TEMPLATES_REPOSITORY_PORT } from './application/ports/notification-templates-repository.port.js'
import { NOTIFICATION_DISPATCH_QUEUE_PORT } from './application/ports/notification-dispatch-queue.port.js'
import { NOTIFICATION_PREFERENCES_REPOSITORY_PORT } from './application/ports/notification-preferences-repository.port.js'
import { UsersRepositoryIdentityFacadeAdapter } from './infrastructure/adapters/users-repository-identity-facade.adapter.js'
import { TelegramNotifyProvider } from './infrastructure/providers/telegram-notify.provider.js'
import { InAppNotifyProvider } from './infrastructure/providers/in-app-notify.provider.js'
import { NotificationTemplatesRepository } from './infrastructure/repositories/notification-templates.repository.js'
import { NotificationsRepository } from './infrastructure/repositories/notifications.repository.js'
import { NotificationPreferencesRepository } from './infrastructure/repositories/notification-preferences.repository.js'
import { BullmqNotificationDispatchQueueAdapter } from './infrastructure/queues/bullmq-notification-dispatch-queue.adapter.js'
import { OutboxToNotificationsConsumer } from './infrastructure/consumers/outbox-to-notifications.consumer.js'
import { ListOwnNotificationsUseCase } from './application/use-cases/list-own-notifications.use-case.js'
import { DispatchNotificationUseCase } from './application/use-cases/dispatch-notification.use-case.js'
import { GetUserPreferencesUseCase } from './application/use-cases/get-user-preferences.use-case.js'
import { UpdateUserPreferencesUseCase } from './application/use-cases/update-user-preferences.use-case.js'
import { ListUndeliveredNotificationsUseCase } from './application/use-cases/list-undelivered-notifications.use-case.js'
import { NotificationsFeedController } from './presentation/notifications-feed.controller.js'
import { NotificationPreferencesController } from './presentation/notification-preferences.controller.js'
import { NotificationsDiagnosticsController } from './presentation/notifications-diagnostics.controller.js'

@Module({
  imports: [AuthModule, TenancyModule],
  providers: [
    { provide: IDENTITY_FACADE_PORT, useClass: UsersRepositoryIdentityFacadeAdapter },
    { provide: NOTIFICATIONS_REPOSITORY_PORT, useClass: NotificationsRepository },
    { provide: NOTIFY_PROVIDER_TELEGRAM, useClass: TelegramNotifyProvider },
    { provide: NOTIFY_PROVIDER_IN_APP, useClass: InAppNotifyProvider },
    { provide: NOTIFICATION_TEMPLATES_REPOSITORY_PORT, useClass: NotificationTemplatesRepository },
    { provide: NOTIFICATION_DISPATCH_QUEUE_PORT, useClass: BullmqNotificationDispatchQueueAdapter },
    { provide: ListOwnNotificationsUseCase, useClass: ListOwnNotificationsUseCase },
    { provide: DispatchNotificationUseCase, useClass: DispatchNotificationUseCase },
    { provide: NOTIFICATION_PREFERENCES_REPOSITORY_PORT, useClass: NotificationPreferencesRepository },
    { provide: GetUserPreferencesUseCase, useClass: GetUserPreferencesUseCase },
    { provide: UpdateUserPreferencesUseCase, useClass: UpdateUserPreferencesUseCase },
    { provide: ListUndeliveredNotificationsUseCase, useClass: ListUndeliveredNotificationsUseCase },
    UsersRepositoryIdentityFacadeAdapter,
    NotificationsRepository,
    TelegramNotifyProvider,
    InAppNotifyProvider,
    NotificationTemplatesRepository,
    NotificationPreferencesRepository,
    BullmqNotificationDispatchQueueAdapter,
    OutboxToNotificationsConsumer,
  ],
  exports: [
    IDENTITY_FACADE_PORT,
    NOTIFICATIONS_REPOSITORY_PORT,
    NOTIFY_PROVIDER_TELEGRAM,
    NOTIFY_PROVIDER_IN_APP,
    NOTIFICATION_TEMPLATES_REPOSITORY_PORT,
    NOTIFICATION_PREFERENCES_REPOSITORY_PORT,
    DispatchNotificationUseCase,
  ],
  controllers: [NotificationsFeedController, NotificationPreferencesController, NotificationsDiagnosticsController],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS-модуль: пустое тело класса — его контракт, вся конфигурация в декораторе @Module(...) выше.
export class NotificationsModule {}
