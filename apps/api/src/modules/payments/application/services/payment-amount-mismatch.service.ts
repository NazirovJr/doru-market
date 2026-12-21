/**
 * `PaymentAmountMismatchService` — банк подтвердил платёж, но сумма не равна сумме заказа
 * (аудит безопасности, H4). Заказ остаётся `pending_payment`, `escrow_ledger` не трогаем
 * (SRS-ORD-027a: записи в нём есть только у оплаченных заказов). Деньги при этом могли реально
 * прийти, поэтому расхождение видно человеку: `audit_log` + `support_tickets`. Дальше решает
 * оператор — возврат через банк или `AdminPaymentOverrideUseCase`.
 *
 * `audit_log` пишется в `tx` вебхука (сбой откатывает и идемпотентную строку, банк повторит
 * доставку). Тикет — best-effort последним шагом, как в `LatePaymentRefundService`.
 */
import { Inject, Injectable } from '@nestjs/common'
import type { Logger } from 'pino'
import { PINO_LOGGER } from '@/common/logging/pino-logger.token.js'
import { AUDIT_LOG_PORT, type AuditLogPort } from '@/modules/payments/application/ports/audit-log.port.js'
import type { VerifiedWebhookPayload } from '@/modules/payments/application/ports/bank-webhook-verifier.port.js'
import type { PaymentsUnitOfWorkTx } from '@/modules/payments/application/ports/orders-facade.port.js'
import {
  SUPPORT_TICKET_PORT,
  type SupportTicketPort,
} from '@/modules/payments/application/ports/support-ticket.port.js'

const AMOUNT_MISMATCH_ACTION = 'payment_amount_mismatch_webhook'

export interface PaymentAmountMismatchInput {
  readonly tenantId: string
  readonly orderId: string
  readonly payload: VerifiedWebhookPayload
  readonly expectedAmountDiram: bigint
}

@Injectable()
export class PaymentAmountMismatchService {
  public constructor(
    @Inject(AUDIT_LOG_PORT) private readonly auditLog: AuditLogPort,
    @Inject(SUPPORT_TICKET_PORT) private readonly supportTickets: SupportTicketPort,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
  ) {}

  public async handle(input: PaymentAmountMismatchInput, tx: PaymentsUnitOfWorkTx): Promise<void> {
    const { tenantId, orderId, payload } = input
    const metadata = {
      providerRef: payload.providerRef,
      bankEventId: payload.bankEventId,
      expectedAmountDiram: input.expectedAmountDiram.toString(),
      receivedAmountDiram: payload.amountDiram.toString(),
    }
    this.logger.warn({ orderId, ...metadata }, 'payments.webhook.amount_mismatch')
    await this.auditLog.appendPaymentOverride(
      { tenantId, entityId: orderId, action: AMOUNT_MISMATCH_ACTION, metadata },
      tx,
    )
    await this.createSupportTicketBestEffort(input)
  }

  private async createSupportTicketBestEffort(input: PaymentAmountMismatchInput): Promise<void> {
    const { tenantId, orderId, payload, expectedAmountDiram } = input
    try {
      await this.supportTickets.createSystemAutoTicket({
        tenantId,
        orderId,
        category: 'payment_issue',
        description: `Bank confirmed ${payload.amountDiram.toString()} diram, order ${orderId} expects ${expectedAmountDiram.toString()} (providerRef ${payload.providerRef})`,
      })
    } catch (error) {
      this.logger.error({ orderId, err: error }, 'payment_amount_mismatch_support_ticket_failed')
    }
  }
}
