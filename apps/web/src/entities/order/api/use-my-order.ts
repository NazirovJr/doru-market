import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { CustomerOrderDetailDto } from '@dorutj/contracts'
import type { HttpError } from '@/shared/api/http-client'
import { fetchMyOrder } from './orders.api'

export const myOrderQueryKey = (orderId: string): readonly ['orders', 'mine', string] => ['orders', 'mine', orderId]

export function useMyOrder(orderId: string | undefined, options: { readonly enabled?: boolean } = {}): UseQueryResult<CustomerOrderDetailDto, HttpError> {
  return useQuery<CustomerOrderDetailDto, HttpError>({
    queryKey: myOrderQueryKey(orderId ?? ''),
    queryFn: ({ signal }) => fetchMyOrder(orderId ?? '', signal),
    enabled: orderId !== undefined && (options.enabled ?? true),
  })
}
