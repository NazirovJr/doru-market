import { describe, expect, it, vi } from 'vitest'
import type { Logger } from 'pino'
import type { AuditLogPort } from '@/modules/payments/application/ports/audit-log.port.js'
import type { PaymentsUnitOfWorkTx } from '@/modules/payments/application/ports/orders-facade.port.js'
import type { SupportTicketPort } from '@/modules/payments/application/ports/support-ticket.port.js'
import {
  PaymentAmountMismatchService,
  type PaymentAmountMismatchInput,
} from './payment-amount-mismatch.service.js'

const TX_MARKER: PaymentsUnitOfWorkTx = { marker: 'tx' }

const INPUT: PaymentAmountMismatchInput = {
  tenantId: 'tenant-1',
  orderId: 'order-1',
  payload: {
    bankEventId: 'evt-1',
    providerRef: 'inv-1',
    type: 'payment_confirmed',
    amountDiram: 1n,
    occurredAt: new Date('2026-12-21T10:00:00Z'),
  },
  expectedAmountDiram: 15_000n,
}

function buildHarness() {
  const appendPaymentOverride = vi.fn<AuditLogPort['appendPaymentOverride']>().mockResolvedValue(undefined)
  const createSystemAutoTicket = vi
    .fn<SupportTicketPort['createSystemAutoTicket']>()
    .mockResolvedValue({ ticketId: 'ticket-1' })
  const logger = { warn: vi.fn(), error: vi.fn() }
  const service = new PaymentAmountMismatchService(
    { appendPaymentOverride },
    { createSystemAutoTicket },
    logger as unknown as Logger,
  )
  return { service, appendPaymentOverride, createSystemAutoTicket, logger }
}

describe('PaymentAmountMismatchService', () => {
  it('пишет audit_log с обеими суммами в tx вебхука и заводит тикет', async () => {
    const h = buildHarness()

    await h.service.handle(INPUT, TX_MARKER)

    expect(h.appendPaymentOverride).toHaveBeenCalledExactlyOnceWith(
      {
        tenantId: 'tenant-1',
        entityId: 'order-1',
        action: 'payment_amount_mismatch_webhook',
        metadata: {
          providerRef: 'inv-1',
          bankEventId: 'evt-1',
          expectedAmountDiram: '15000',
          receivedAmountDiram: '1',
        },
      },
      TX_MARKER,
    )
    expect(h.createSystemAutoTicket).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tenantId: 'tenant-1', orderId: 'order-1', category: 'payment_issue' }),
    )
  })

  it('сбой создания тикета не роняет обработку вебхука', async () => {
    const h = buildHarness()
    h.createSystemAutoTicket.mockRejectedValue(new Error('db down'))

    await expect(h.service.handle(INPUT, TX_MARKER)).resolves.toBeUndefined()

    expect(h.logger.error).toHaveBeenCalledOnce()
  })

  it('сбой audit_log пробрасывается: транзакция откатится, банк повторит доставку', async () => {
    const h = buildHarness()
    h.appendPaymentOverride.mockRejectedValue(new Error('audit down'))

    await expect(h.service.handle(INPUT, TX_MARKER)).rejects.toThrow('audit down')
    expect(h.createSystemAutoTicket).not.toHaveBeenCalled()
  })
})
