/**
 * `CustomerOrdersController` — «Мои заказы» покупателя: `GET /api/v1/orders/mine` и
 * `GET /api/v1/orders/mine/:id`. Только роль `customer`; владение и тенант проверяются в use case'ах,
 * чужой заказ отвечает `404`. Статический сегмент `mine` приоритетнее `:id` в маршрутизаторе Fastify.
 */
import { Controller, Get, HttpCode, Inject, InternalServerErrorException, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common'
import { cursorQuerySchema, ErrorCode, ok, type CursorQuery, type CustomerOrderDetailDto, type SuccessEnvelope } from '@dorutj/contracts'
import { HttpStatus } from '@/common/http/http-status.constants.js'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import { AuthGuard, CurrentUser, Roles, RolesGuard, type JwtClaims } from '@/modules/auth/index.js'
import { ListMyOrdersUseCase } from '@/modules/orders/application/customer-orders/list-my-orders.use-case.js'
import { GetMyOrderUseCase } from '@/modules/orders/application/customer-orders/get-my-order.use-case.js'

const UUID_PIPE = new ParseUUIDPipe({ version: '4' })

@Controller({ path: 'orders/mine', version: '1' })
@UseGuards(AuthGuard, RolesGuard)
export class CustomerOrdersController {
  constructor(
    @Inject(ListMyOrdersUseCase) private readonly listMyOrders: ListMyOrdersUseCase,
    @Inject(GetMyOrderUseCase) private readonly getMyOrder: GetMyOrderUseCase,
  ) {}

  @Get()
  @HttpCode(HttpStatus.Ok)
  @Roles('customer')
  async list(
    @CurrentUser() claims: JwtClaims,
    @Query(new ZodValidationPipe(cursorQuerySchema)) query: CursorQuery,
  ): Promise<SuccessEnvelope<unknown>> {
    const result = await this.listMyOrders.execute({
      tenantId: requireTenantId(claims),
      customerId: claims.sub,
      limit: query.limit,
      cursor: query.cursor ?? null,
    })
    return ok(result.items, { pagination: { nextCursor: result.nextCursor, hasMore: result.hasMore, limit: query.limit } })
  }

  @Get(':id')
  @HttpCode(HttpStatus.Ok)
  @Roles('customer')
  async detail(
    @Param('id', UUID_PIPE) orderId: string,
    @CurrentUser() claims: JwtClaims,
  ): Promise<SuccessEnvelope<CustomerOrderDetailDto>> {
    return ok(await this.getMyOrder.execute({ tenantId: requireTenantId(claims), customerId: claims.sub, orderId }))
  }
}

/** `customer` всегда привязан к тенанту; `null` здесь — рассинхрон токена, а не ошибка клиента. */
function requireTenantId(claims: JwtClaims): string {
  if (claims.tenantId === null) {
    throw new InternalServerErrorException({
      code: ErrorCode.INTERNAL_ERROR,
      message: 'customer orders endpoints require a tenant-scoped actor',
    })
  }
  return claims.tenantId
}
