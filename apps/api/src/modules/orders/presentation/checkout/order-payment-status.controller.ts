/**
 * `OrderPaymentStatusController` — `GET /api/v1/orders/:id/payment-status`: состояние оплаты заказа
 * текущего покупателя (SRS-PAY-002). Чужой заказ — 403, чужой тенант/нет заказа — 404.
 */
import { Controller, Get, Inject, InternalServerErrorException, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common'
import { ErrorCode, ok, type OrderPaymentStatusDto, type SuccessEnvelope } from '@dorutj/contracts'
import { AuthGuard, CurrentUser, Roles, RolesGuard, type JwtClaims } from '@/modules/auth/index.js'
import { GetOrderPaymentStatusUseCase } from '@/modules/orders/application/order-lifecycle/get-order-payment-status.use-case.js'

const UUID_PIPE = new ParseUUIDPipe({ version: '4' })

@Controller({ path: 'orders', version: '1' })
@UseGuards(AuthGuard, RolesGuard)
export class OrderPaymentStatusController {
  constructor(@Inject(GetOrderPaymentStatusUseCase) private readonly getOrderPaymentStatus: GetOrderPaymentStatusUseCase) {}

  @Get(':id/payment-status')
  @Roles('customer')
  async paymentStatus(
    @Param('id', UUID_PIPE) orderId: string,
    @CurrentUser() claims: JwtClaims,
  ): Promise<SuccessEnvelope<OrderPaymentStatusDto>> {
    if (claims.tenantId === null) {
      throw new InternalServerErrorException({
        code: ErrorCode.INTERNAL_ERROR,
        message: 'payment-status requires a tenant-scoped actor (super_admin is not in @Roles for this route)',
      })
    }
    return ok(await this.getOrderPaymentStatus.execute({ tenantId: claims.tenantId, orderId, customerId: claims.sub }))
  }
}
