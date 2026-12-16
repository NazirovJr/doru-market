/** `GET /api/v1/orders/mine` и `GET /api/v1/orders/mine/:id` — «Мои заказы» покупателя. */
import type { CustomerOrderDetailDto, CustomerOrderListItemDto, PaginationMeta } from '@dorutj/contracts'
import { httpGetJson, httpGetJsonWithMeta } from '@/shared/api/http-client'

const MY_ORDERS_PATH = '/api/v1/orders/mine'
export const MY_ORDERS_PAGE_SIZE = 20

export interface MyOrdersPage {
  readonly items: readonly CustomerOrderListItemDto[]
  readonly nextCursor: string | null
}

function readNextCursor(meta: Readonly<Record<string, unknown>> | undefined): string | null {
  const pagination = meta?.pagination as Partial<PaginationMeta> | undefined
  return pagination?.hasMore === true && typeof pagination.nextCursor === 'string' ? pagination.nextCursor : null
}

export async function fetchMyOrders(cursor: string | null, signal?: AbortSignal): Promise<MyOrdersPage> {
  const { data, meta } = await httpGetJsonWithMeta<readonly CustomerOrderListItemDto[]>(
    MY_ORDERS_PATH,
    { limit: String(MY_ORDERS_PAGE_SIZE), cursor: cursor ?? undefined },
    signal,
  )
  return { items: data, nextCursor: readNextCursor(meta) }
}

export function fetchMyOrder(orderId: string, signal?: AbortSignal): Promise<CustomerOrderDetailDto> {
  return httpGetJson<CustomerOrderDetailDto>(`${MY_ORDERS_PATH}/${encodeURIComponent(orderId)}`, undefined, signal)
}
