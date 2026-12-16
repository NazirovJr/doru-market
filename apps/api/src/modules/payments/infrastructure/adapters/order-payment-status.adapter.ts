/**
 * `OrderPaymentStatusAdapter` — реализация `orders`-контракта `OrderPaymentStatusPort` поверх
 * `payment_operations` (счёт `create_bill` + подтверждения банка `payment_confirmed`/`payment_failed`).
 * Только чтение локальной БД: провайдер не опрашивается (SRS-PAY-002).
 * Класс экспортируется через `payments/index.ts` и биндится в `orders.module.ts` через `useExisting`
 * (тот же приём, что `PaymentInvoiceAdapter`).
 */
import { Inject, Injectable } from '@nestjs/common'
import { desc, eq } from 'drizzle-orm'
import { DRIZZLE_DB, type DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { paymentOperations } from '@/db/schema/payments.js'
import {
  ORDER_PAYMENT_STATUS_PORT,
  type OrderPaymentOperationsSnapshot,
  type OrderPaymentStatusPort,
} from '@/modules/orders/index.js'

export { ORDER_PAYMENT_STATUS_PORT }

@Injectable()
export class OrderPaymentStatusAdapter implements OrderPaymentStatusPort {
  public constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  public async getOperationsSnapshot(orderId: string): Promise<OrderPaymentOperationsSnapshot> {
    const rows = await this.db
      .select({
        operationType: paymentOperations.operationType,
        status: paymentOperations.status,
        providerRef: paymentOperations.providerRef,
        qrPayload: paymentOperations.qrPayload,
        expiresAt: paymentOperations.expiresAt,
      })
      .from(paymentOperations)
      .where(eq(paymentOperations.orderId, orderId))
      .orderBy(desc(paymentOperations.createdAt))
    const bill = rows.find(
      (row) => row.operationType === 'create_bill' && row.providerRef !== null && row.qrPayload !== null && row.expiresAt !== null,
    )
    return {
      invoice:
        bill?.providerRef == null || bill.qrPayload === null || bill.expiresAt === null
          ? null
          : { providerRef: bill.providerRef, qrPayload: bill.qrPayload, expiresAt: bill.expiresAt },
      isPaymentConfirmed: rows.some((row) => row.operationType === 'payment_confirmed' && row.status === 'succeeded'),
      isPaymentFailed: rows.some((row) => row.operationType === 'payment_failed'),
    }
  }
}
