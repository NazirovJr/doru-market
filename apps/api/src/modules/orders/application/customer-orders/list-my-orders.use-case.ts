/** `GET /orders/mine` — страница заказов текущего покупателя, новые сверху (keyset по `created_at, id`). */
import { Inject, Injectable } from '@nestjs/common'
import { decodeCursor, encodeCursor, InvalidCursorError, type CustomerOrderListItemDto } from '@dorutj/contracts'
import {
  CUSTOMER_ORDERS_READ_REPOSITORY,
  type CustomerOrderListRow,
  type CustomerOrdersReadPort,
} from '@/modules/orders/application/ports/customer-orders-read.port.js'

export interface ListMyOrdersCommand {
  readonly tenantId: string
  readonly customerId: string
  readonly limit: number
  readonly cursor: string | null
}

export interface ListMyOrdersResult {
  readonly items: readonly CustomerOrderListItemDto[]
  readonly nextCursor: string | null
  readonly hasMore: boolean
}

@Injectable()
export class ListMyOrdersUseCase {
  constructor(@Inject(CUSTOMER_ORDERS_READ_REPOSITORY) private readonly repository: CustomerOrdersReadPort) {}

  async execute(cmd: ListMyOrdersCommand): Promise<ListMyOrdersResult> {
    const after = cmd.cursor === null ? null : parseCursor(cmd.cursor)
    const rows = await this.repository.list({ tenantId: cmd.tenantId, customerId: cmd.customerId, limit: cmd.limit, after })
    const hasMore = rows.length > cmd.limit
    const page = hasMore ? rows.slice(0, cmd.limit) : rows
    const last = page.at(-1)
    return {
      items: page.map(toListItem),
      hasMore,
      nextCursor: hasMore && last !== undefined ? encodeCursor({ v: last.createdAt.toISOString(), id: last.id }) : null,
    }
  }
}

function parseCursor(raw: string): { createdAt: Date; id: string } {
  const decoded = decodeCursor(raw)
  const createdAt = typeof decoded?.v === 'string' ? new Date(decoded.v) : null
  if (decoded === null || createdAt === null || Number.isNaN(createdAt.getTime())) {
    throw new InvalidCursorError('Cannot decode cursor', { raw })
  }
  return { createdAt, id: decoded.id }
}

function toListItem(row: CustomerOrderListRow): CustomerOrderListItemDto {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    pharmacyName: row.pharmacyName,
    totalAmountDiram: row.totalAmountDiram,
    itemsCount: row.itemsCount,
  }
}
