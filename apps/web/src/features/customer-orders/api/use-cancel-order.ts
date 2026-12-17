import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query'
import type { CancelOrderRequest } from '@dorutj/contracts'
import { httpPostJson, type HttpError } from '@/shared/api/http-client'
import { MY_ORDERS_QUERY_KEY } from '@/entities/order'

const CUSTOMER_CANCEL_REASON: CancelOrderRequest['reason'] = 'customer_changed_mind'

/** `POST /api/v1/orders/:id/cancel`; после успеха список и карточка заказа перезапрашиваются. */
export function useCancelOrder(orderId: string): UseMutationResult<unknown, HttpError, undefined> {
  const queryClient = useQueryClient()
  return useMutation<unknown, HttpError, undefined>({
    mutationFn: () =>
      httpPostJson<unknown>(`/api/v1/orders/${encodeURIComponent(orderId)}/cancel`, { reason: CUSTOMER_CANCEL_REASON }),
    retry: 0,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MY_ORDERS_QUERY_KEY }),
  })
}
