/**
 * `GET /orders/mine/:id` — детали своего заказа с доступными действиями. Чужой заказ, чужой тенант
 * и несуществующий id дают один и тот же `404` (SRS-API-046).
 */
import { Inject, Injectable } from '@nestjs/common'
import { NotFoundError, type CustomerOrderDetailDto } from '@dorutj/contracts'
import { CLOCK, type Clock } from '@/shared-kernel/application/ports/clock.port.js'
import { OrdersFacade } from '@/modules/orders/application/orders.facade.js'
import { OrderPolicy } from '@/modules/orders/application/policies/order.policy.js'
import {
  CUSTOMER_ORDERS_READ_REPOSITORY,
  type CustomerOrdersReadPort,
} from '@/modules/orders/application/ports/customer-orders-read.port.js'
import { buildStatusHistory, canRequestReturn } from './customer-order-actions.policy.js'

export interface GetMyOrderCommand {
  readonly tenantId: string
  readonly customerId: string
  readonly orderId: string
}

@Injectable()
export class GetMyOrderUseCase {
  constructor(
    @Inject(CUSTOMER_ORDERS_READ_REPOSITORY) private readonly repository: CustomerOrdersReadPort,
    @Inject(OrdersFacade) private readonly ordersFacade: OrdersFacade,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(cmd: GetMyOrderCommand): Promise<CustomerOrderDetailDto> {
    const detail = await this.repository.findDetail(cmd.tenantId, cmd.customerId, cmd.orderId)
    const order = detail === null ? null : await this.ordersFacade.getOrderById(cmd.tenantId, cmd.orderId)
    if (detail === null || order === null) {
      throw new NotFoundError({ resource: 'order', orderId: cmd.orderId })
    }
    // Правило отмены — единственный источник `OrderPolicy.canCancel`, тот же, что проверяет `POST /orders/:id/cancel`.
    const canCancel = OrderPolicy.canCancel(order, { role: 'customer', userId: cmd.customerId, pharmacyId: null })
    const returnContext = await this.repository.getReturnContext(cmd.tenantId, cmd.orderId)
    return {
      id: detail.id,
      orderNumber: detail.orderNumber,
      status: detail.status,
      createdAt: detail.createdAt.toISOString(),
      paymentMethod: detail.paymentMethod,
      itemsTotalDiram: detail.itemsTotalDiram,
      deliveryFeeDiram: detail.deliveryFeeDiram,
      totalAmountDiram: detail.totalAmountDiram,
      deliveryAddress: detail.deliveryAddress,
      cancelReason: detail.cancelReason,
      pharmacy: detail.pharmacy,
      items: detail.items,
      statusHistory: buildStatusHistory(detail),
      actions: { canCancel, canRequestReturn: canRequestReturn(detail, returnContext, this.clock.now()) },
    }
  }
}
