/**
 * `AuditLogModule` (SRS-ADM-001/062-064) — DI для `AuditLogPort`.
 *
 * `@Global()` — осознанное исключение из правила явного `imports: [...]` (`docs/architecture/clean-architecture.md` §1.3,
 * `AGENTS.md` правило 2): `audit_log` — сквозной инфраструктурный сервис, пишется из любого модуля через общий порт
 * (SRS-ADM-001), круг потребителей растёт с каждым чувствительным админ-действием. Не копировать приём на бизнес-модули
 * без такого же обоснования: `OrdersModule` глобален по другой причине (разрыв цикла `orders`↔`payments`).
 *
 * `AUDIT_LOG_QUERY_PORT` экспортируется для админских read-use case (`ListAuditLogUseCase`, `list-reconciliation-alerts.use-case.ts`).
 */
import { Global, Module } from '@nestjs/common'
import { AuthModule } from '@/modules/auth/index.js'
import { AUDIT_LOG_PORT } from './audit-log.port.js'
import { AUDIT_LOG_QUERY_PORT } from './audit-log-query.port.js'
import { AUDIT_LOG_PORT_PROVIDER, AUDIT_LOG_QUERY_PORT_PROVIDER } from './infrastructure/audit-log.repository.js'
import { ListAuditLogUseCase } from './application/use-cases/list-audit-log.use-case.js'
import { AuditLogController } from './presentation/audit-log.controller.js'
import { AUDIT_RETENTION_CONFIG, AUDIT_RETENTION_CONFIG_PROVIDER } from './config/audit-retention.config.js'

@Global()
@Module({
  imports: [AuthModule],
  controllers: [AuditLogController],
  providers: [AUDIT_LOG_PORT_PROVIDER, AUDIT_LOG_QUERY_PORT_PROVIDER, ListAuditLogUseCase, AUDIT_RETENTION_CONFIG_PROVIDER],
  exports: [AUDIT_LOG_PORT, AUDIT_LOG_QUERY_PORT, AUDIT_RETENTION_CONFIG],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS-модуль: пустое тело класса — его контракт, вся конфигурация в декораторе @Module(...) выше.
export class AuditLogModule {}
