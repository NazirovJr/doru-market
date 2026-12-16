/**
 * `GetOrderPaymentStatusUseCase` — `GET /api/v1/orders/:id/payment-status`: состояние оплаты заказа
 * покупателя. Заказ чужого тенанта неотличим от несуществующего (404, SRS-API-046); чужой покупатель
 * того же тенанта — 403. Статус оплаты выводится из подтверждений банка (`payment_operations`), а не из
 * опроса провайдера (SRS-PAY-002).
 */
import { Inject, Injectable } from '@nestjs/common'
import {
  ForbiddenError,
  NotFoundError,
  type OrderPaymentStatus,
  type OrderPaymentStatusDto,
} from '@dorutj/contracts'
import { CLOCK, type Clock } from '@/shared-kernel/index.js'
import { OrdersFacade } from '@/modules/orders/application/orders.facade.js'
import {
  ORDER_PAYMENT_STATUS_PORT,
  type OrderPaymentOperationsSnapshot,
  type OrderPaymentStatusPort,
} from '@/modules/orders/application/ports/order-payment-status.port.js'
import type { Order } from '@/modules/orders/domain/order.entity.js'

export interface GetOrderPaymentStatusQuery {
  readonly tenantId: string
  readonly orderId: string
  readonly customerId: string
}

@Injectable()
export class GetOrderPaymentStatusUseCase {
  constructor(
    @Inject(OrdersFacade) private readonly ordersFacade: OrdersFacade,
    @Inject(ORDER_PAYMENT_STATUS_PORT) private readonly paymentStatusPort: OrderPaymentStatusPort,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(query: GetOrderPaymentStatusQuery): Promise<OrderPaymentStatusDto> {
    const order = await this.findAuthorizedOrder(query)
    if (order.paymentMethod === 'cash_courier') {
      return toDto(order, 'not_required', null)
    }
    const snapshot = await this.paymentStatusPort.getOperationsSnapshot(order.id)
    return toDto(order, this.resolveStatus(snapshot), snapshot)
  }

  private async findAuthorizedOrder(query: GetOrderPaymentStatusQuery): Promise<Order> {
    const order = await this.ordersFacade.getOrderById(query.tenantId, query.orderId)
    if (order?.tenantId !== query.tenantId) {
      throw new NotFoundError({ resource: 'order', orderId: query.orderId })
    }
    if (order.customerId !== query.customerId) {
      throw new ForbiddenError('Order does not belong to the requesting customer', { orderId: query.orderId })
    }
    return order
  }

  private resolveStatus(snapshot: OrderPaymentOperationsSnapshot): OrderPaymentStatus {
    if (snapshot.isPaymentConfirmed) return 'paid'
    if (snapshot.isPaymentFailed) return 'failed'
    if (snapshot.invoice === null) return 'invoice_pending'
    return snapshot.invoice.expiresAt.getTime() <= this.clock.now().getTime() ? 'expired' : 'awaiting_payment'
  }
}

function toDto(
  order: Order,
  paymentStatus: OrderPaymentStatus,
  snapshot: OrderPaymentOperationsSnapshot | null,
): OrderPaymentStatusDto {
  const invoice = snapshot?.invoice ?? null
  return {
    orderId: order.id,
    orderStatus: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus,
    totalAmountDiram: Number(order.totalAmount.diram),
    invoice:
      invoice === null
        ? null
        : { providerRef: invoice.providerRef, qrPayload: invoice.qrPayload, expiresAt: invoice.expiresAt.toISOString() },
  }
}
