import { ErrorCode, type CartItemResponseDto } from '@dorutj/contracts'
import type { CreateOrderExcludedItem } from '../api/create-order.api'

/** Позиция, которая осталась в корзине и в заказ не попала (`meta.excludedItems`, SRS-ORD-015). */
export interface ExcludedCartItem {
  readonly cartItemId: string
  readonly medicineName: string
  readonly reason: string
}

/**
 * Что осталось в корзине после оформления: рецептурные позиции клиент в заказ не отправлял, остальное
 * исключил сервер (например, аптека приостановлена). Названия берутся из корзины: исключённые строки
 * сервер в ней сохраняет.
 */
export function listExcludedCartItems(
  cartItems: readonly CartItemResponseDto[],
  serverExcluded: readonly CreateOrderExcludedItem[],
): readonly ExcludedCartItem[] {
  const reasonById = new Map(serverExcluded.map((item) => [item.cartItemId, item.reason]))
  return cartItems.flatMap((item) => {
    const reason =
      reasonById.get(item.id) ??
      (item.isPrescriptionRequired ? ErrorCode.PRESCRIPTION_NOT_VERIFIED : undefined)
    return reason === undefined ? [] : [{ cartItemId: item.id, medicineName: item.medicineTradeName, reason }]
  })
}
