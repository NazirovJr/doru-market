/**
 * Drizzle-схема «Группа F»: `support_tickets`, `order_disputes`, `dispute_status_history` (EP-11/14).
 *
 * `supportTickets` — типизированное определение таблицы из миграции `0034_support_tickets_audit_log.sql` (её пишет
 * `EscrowReconciliationJob` через сырой `pg`-адаптер, `apps/worker/src/jobs/payout/pg-support-ticket.adapter.ts`);
 * SLA-колонки `firstResponseDueAt`/`firstRespondedAt`/`priority` (SRS-ADM-075/076/078,
 * `27-module-admin-moderation-onboarding.md`) добавлены миграцией `0038_support_ticket_sla_fields.sql`.
 * Все колонки таблицы должны быть в одном `pgTable`.
 *
 * `orderDisputes`/`disputeStatusHistory` — DDL 1:1 `11-database-schema.md` (строки 988-1030), миграция
 * `0037_returns_disputes_support.sql`. Домена поверх них пока нет (D-EP11-6); лежат здесь, а не в `returns.ts`,
 * как таблицы DDL-группы «споры/поддержка».
 */
import { sql } from 'drizzle-orm'
import { bigint, boolean, check, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import {
  disputeStatusEnum,
  supportTicketCategoryEnum,
  supportTicketChannelEnum,
  supportTicketStatusEnum,
  userRoleEnum,
} from './enums.schema.js'
import { orders } from './orders.js'
import { tenants } from './tenants.js'
import { users } from './users.js'

export const SUPPORT_TICKETS_TABLE = 'support_tickets'

export const supportTickets = pgTable(SUPPORT_TICKETS_TABLE, {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  channel: supportTicketChannelEnum('channel').notNull(),
  category: supportTicketCategoryEnum('category').notNull(),
  isEscrowBlocking: boolean('is_escrow_blocking').notNull().default(false),
  status: supportTicketStatusEnum('status').notNull().default('open'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).default(sql`NOW()`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).default(sql`NOW()`),
  // DTJ-278 (0038_support_ticket_sla_fields.sql) — SLA первого ответа + приоритет, см. JSDoc файла.
  firstResponseDueAt: timestamp('first_response_due_at', { withTimezone: true }),
  firstRespondedAt: timestamp('first_responded_at', { withTimezone: true }),
  priority: smallint('priority').notNull().default(0),
  // DTJ-280 (0045_support_ticket_last_escalated_at.sql) — анти-дребезг повторной эскалации
  // SupportSlaMonitorJob: SQL-скан воркера фильтрует по этому полю (см. JSDoc entity-метода
  // SupportTicket.escalatePriority()).
  lastEscalatedAt: timestamp('last_escalated_at', { withTimezone: true }),
})

export type SupportTicketRow = typeof supportTickets.$inferSelect
export type SupportTicketInsert = typeof supportTickets.$inferInsert

export const ORDER_DISPUTES_TABLE = 'order_disputes'

export const orderDisputes = pgTable(
  ORDER_DISPUTES_TABLE,
  {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    supportTicketId: uuid('support_ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'restrict' }),
    status: disputeStatusEnum('status').notNull().default('open'),
    priority: smallint('priority').notNull().default(0),
    resolutionReason: text('resolution_reason'),
    resolutionAmountDiram: bigint('resolution_amount_diram', { mode: 'bigint' }),
    resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    resolvedByRole: userRoleEnum('resolved_by_role'),
    resolutionDueAt: timestamp('resolution_due_at', { withTimezone: true }).notNull(),
    slaPausedAt: timestamp('sla_paused_at', { withTimezone: true }),
    tenantRefundConfirmedAt: timestamp('tenant_refund_confirmed_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().default(sql`NOW()`),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    check(
      'chk_order_disputes_terminal_requires_reason',
      sql`${table.status} NOT IN ('resolved_reject', 'resolved_refund_full', 'resolved_refund_partial', 'resolved_adjustment')
          OR (${table.resolutionReason} IS NOT NULL AND ${table.resolvedByUserId} IS NOT NULL)`,
    ),
  ],
)

export type OrderDisputeRow = typeof orderDisputes.$inferSelect
export type OrderDisputeInsert = typeof orderDisputes.$inferInsert

export const DISPUTE_STATUS_HISTORY_TABLE = 'dispute_status_history'

export const disputeStatusHistory = pgTable(DISPUTE_STATUS_HISTORY_TABLE, {
  id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
  disputeId: uuid('dispute_id')
    .notNull()
    .references(() => orderDisputes.id, { onDelete: 'cascade' }),
  statusFrom: disputeStatusEnum('status_from'),
  statusTo: disputeStatusEnum('status_to').notNull(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`NOW()`),
})

export type DisputeStatusHistoryRow = typeof disputeStatusHistory.$inferSelect
export type DisputeStatusHistoryInsert = typeof disputeStatusHistory.$inferInsert
