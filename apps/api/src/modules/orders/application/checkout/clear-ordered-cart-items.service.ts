import { Inject, Injectable, Logger } from '@nestjs/common'
import {
  CART_REPOSITORY,
  type CartItemRecord,
  type CartRepository,
} from '@/modules/orders/application/cart/ports/cart.repository.port.js'
import type { Order } from '@/modules/orders/domain/order.entity.js'

export interface ClearOrderedCartItemsInput {
  readonly tenantId: string
  readonly checkoutAttemptId: string
}

/**
 * Оформленные позиции уходят из корзины ПОСЛЕ коммита групп: удаляются строки аптек, по которым
 * создан заказ; строки неудавшихся групп и исключённые (приостановка/Rx) остаются. Сбой очистки
 * не должен превращать уже созданные заказы в 500 — логируем без ре-броска.
 */
@Injectable()
export class ClearOrderedCartItemsService {
  private readonly logger = new Logger(ClearOrderedCartItemsService.name)

  constructor(@Inject(CART_REPOSITORY) private readonly cartRepository: CartRepository) {}

  async clear(
    createdOrders: readonly Order[],
    orderableItems: readonly CartItemRecord[],
    input: ClearOrderedCartItemsInput,
  ): Promise<void> {
    const orderedPharmacyIds = new Set(createdOrders.map((order) => order.pharmacyId))
    const orderedItemIds = orderableItems
      .filter((item) => orderedPharmacyIds.has(item.pharmacyId))
      .map((item) => item.id)
    if (orderedItemIds.length === 0) {
      return
    }
    try {
      await this.cartRepository.deleteItemsByIds(input.tenantId, orderedItemIds)
    } catch (error) {
      this.logger.error(
        `Не удалось очистить корзину после оформления (attempt ${input.checkoutAttemptId}): ${String(error)}`,
      )
    }
  }
}
