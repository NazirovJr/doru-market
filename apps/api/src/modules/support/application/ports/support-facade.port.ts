/**
 * `SupportFacade` (SRS-ADM-074) — публичный контракт модуля `support` для внешних модулей (D-27,
 * `docs/architecture/clean-architecture.md` §1.2). Токен `SUPPORT_FACADE` объявлен в `modules/support/index.ts`, форма
 * интерфейса — здесь (как `payments-facade.port.ts`).
 *   - `createTicket` — человеческие каналы (`in_app`/`telegram_bot`/`phone`); им пользуется и собственный
 *     presentation-слой модуля, чтобы точка входа была единой.
 *   - `createAutoTicket` — системные инициаторы из других модулей (`ReturnsFacade`, переадресация `reason='undelivered'`);
 *     `DeliveryFacade` как вызывающая сторона ещё не реализован, поэтому здесь только принимающая часть контракта.
 *   - `escalateTicketPriority` — для `EscalateTicketPriorityController` (HTTP-мост `apps/worker → apps/api`).
 *
 * `SupportTicketSummary` — минимальный DTO для чужих модулей (`id`, `status`, `category`), не полный `SupportTicketDto`
 * (`packages/contracts/src/support.ts`).
 */
import type { SupportTicketCategory, SupportTicketChannel, SupportTicketStatus, UserRole } from '@dorutj/contracts'

/** Минимальный DTO тикета для чужих модулей (не путать с полным `SupportTicketDto`, DTJ-282). */
export interface SupportTicketSummary {
  readonly id: string
  readonly status: SupportTicketStatus
  readonly category: SupportTicketCategory
}

export interface CreateSupportTicketFacadeInput {
  readonly tenantId: string
  readonly orderId?: string
  readonly channel: SupportTicketChannel
  /** Не строгий union — тот же приём, что `CreateSupportTicketCommand.category` (DTJ-279):
   *  вызывающий (DTJ-282, HTTP-слой) валидирует по `SupportTicketCategory.parse()` внутри. */
  readonly category: string
  readonly createdBy?: string
  readonly description?: string
  readonly actorRole: UserRole
}

export interface CreateSupportTicketFacadeResult {
  readonly ticketId: string
}

/** `category` — строгий union (не `string`): вызывающие — ДРУГИЕ модули этого же бэкенда
 *  (внутренний типобезопасный вызов), не непроверенный HTTP-ввод, см. `CreateAutoSupportTicketUseCase`. */
export interface CreateAutoSupportTicketFacadeInput {
  readonly tenantId: string
  readonly orderId?: string
  readonly category: SupportTicketCategory
  readonly description?: string
}

export interface EscalateTicketPriorityFacadeResult {
  readonly ticketId: string
  readonly priority: number
}

export interface SupportFacade {
  createTicket(input: CreateSupportTicketFacadeInput): Promise<CreateSupportTicketFacadeResult>
  createAutoTicket(input: CreateAutoSupportTicketFacadeInput): Promise<SupportTicketSummary>
  escalateTicketPriority(ticketId: string): Promise<EscalateTicketPriorityFacadeResult>
}
