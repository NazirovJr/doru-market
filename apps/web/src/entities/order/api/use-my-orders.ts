import { useInfiniteQuery, type UseInfiniteQueryResult, type InfiniteData } from '@tanstack/react-query'
import type { HttpError } from '@/shared/api/http-client'
import { fetchMyOrders, type MyOrdersPage } from './orders.api'

export const MY_ORDERS_QUERY_KEY = ['orders', 'mine'] as const

export function useMyOrders(options: { readonly enabled?: boolean } = {}): UseInfiniteQueryResult<InfiniteData<MyOrdersPage, string | null>, HttpError> {
  return useInfiniteQuery<MyOrdersPage, HttpError, InfiniteData<MyOrdersPage, string | null>, typeof MY_ORDERS_QUERY_KEY, string | null>({
    queryKey: MY_ORDERS_QUERY_KEY,
    queryFn: ({ pageParam, signal }) => fetchMyOrders(pageParam, signal),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: options.enabled ?? true,
  })
}
