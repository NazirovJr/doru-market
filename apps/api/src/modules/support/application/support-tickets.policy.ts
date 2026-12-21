/**
 * `SupportTicketsPolicy` (SRS-API-038) — правила авторизации обращений в `application/` (policy — application, guard —
 * только грубая роль, `02` §3.4); используется `SupportTicketsController` для `GET /:id`, `POST /:id/messages`,
 * `POST /:id/status`.
 *
 * `actor.tenantId` обязателен: `SupportTicketsRepositoryPort.findById` не фильтрует по тенанту (им пользуется и
 * `EscalateTicketPriorityUseCase`, где тенант заранее неизвестен), поэтому политика сама сверяет
 * `actor.tenantId === ticket.tenantId`; иначе любой `support_agent`/`super_admin` видел бы тикеты чужих тенантов.
 * Для владельца (`createdBy`) тенант сверяется тоже — defense-in-depth.
 *
 * Чистые функции, возвращают `boolean`; ошибку `403 FORBIDDEN` формирует вызывающий код (как `OrderPolicy.canCancel`).
 */
import type { UserRole } from '@dorutj/contracts'
import type { SupportTicket } from '../domain/index.js'

export interface SupportTicketsPolicyActor {
  readonly role: UserRole
  readonly userId: string
  readonly tenantId: string
}

const STAFF_ROLES: ReadonlySet<UserRole> = new Set(['support_agent', 'super_admin'])

function isStaff(role: UserRole): boolean {
  return STAFF_ROLES.has(role)
}

function isSameTenant(actor: SupportTicketsPolicyActor, ticket: SupportTicket): boolean {
  return actor.tenantId === ticket.tenantId
}

export const SupportTicketsPolicy = {
  /** Владелец тикета (`createdBy`, СВОЙ тенант) либо сотрудник поддержки ЭТОГО ЖЕ тенанта. */
  canRead(actor: SupportTicketsPolicyActor, ticket: SupportTicket): boolean {
    if (actor.userId === ticket.createdBy && isSameTenant(actor, ticket)) return true
    return isStaff(actor.role) && isSameTenant(actor, ticket)
  },

  /**
   * ТОЛЬКО сотрудник поддержки СВОЕГО тенанта — официальный ответ агента. Владелец тикета
   * допускается на `POST /:id/messages` ОТДЕЛЬНОЙ веткой в контроллере
   * (`ticket.createdBy === actor.userId`, DTJ-282 «Что сделать» п.1: «владелец ИЛИ
   * support_agent/super_admin» — два разных условия, не одно), не через этот метод.
   */
  canRespond(actor: SupportTicketsPolicyActor, ticket: SupportTicket): boolean {
    return isStaff(actor.role) && isSameTenant(actor, ticket)
  },

  canResolve(actor: SupportTicketsPolicyActor, ticket: SupportTicket): boolean {
    return isStaff(actor.role) && isSameTenant(actor, ticket)
  },

  /**
   * ДОБАВЛЕНО DTJ-282 — `GET /api/v1/support-tickets` (`ListSupportTicketsUseCase`): сотрудник
   * поддержки видит ВСЕ тикеты СВОЕГО тенанта, любая другая роль — только тикеты, где сама
   * является `createdBy` (тот же STAFF_ROLES-набор, что `canRespond`/`canResolve`). Без `ticket`-
   * параметра — тенант-скоуп здесь применяется на уровне SQL-фильтра `list()`
   * (`tenantId: actor.tenantId` ВСЕГДА, независимо от роли, см. `ListSupportTicketsUseCase`),
   * этот метод решает только «свои/все» ВНУТРИ уже гарантированного тенанта.
   */
  canListAll(actor: SupportTicketsPolicyActor): boolean {
    return isStaff(actor.role)
  },
}
