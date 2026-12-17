import { Inject, Injectable } from '@nestjs/common'
import { ForbiddenError } from '@dorutj/contracts'
import {
  CART_REPOSITORY,
  type CartItemRecord,
  type CartRepository,
} from '@/modules/orders/application/cart/ports/cart.repository.port.js'
import {
  CATALOG_FACADE_PORT,
  type CatalogFacadePort,
  type MedicineOrderSnapshot,
} from '@/modules/orders/application/ports/catalog-facade.port.js'
import {
  ONBOARDING_FACADE_PORT,
  type OnboardingFacadePort,
} from '@/modules/orders/application/ports/onboarding-facade.port.js'
import type { CheckoutCommand } from './dto/checkout-command.dto.js'
import type { CheckoutExcludedItemDto } from './dto/checkout-result.dto.js'

const PHARMACY_SUSPENDED_REASON = 'PHARMACY_SUSPENDED'

/** Загрузка строк корзины checkout: ownership, исключение приостановленных аптек, снэпшоты каталога. */
@Injectable()
export class LoadCheckoutItemsService {
  constructor(
    @Inject(CART_REPOSITORY) private readonly cartRepository: CartRepository,
    @Inject(ONBOARDING_FACADE_PORT) private readonly onboardingFacade: OnboardingFacadePort,
    @Inject(CATALOG_FACADE_PORT) private readonly catalogFacade: CatalogFacadePort,
  ) {}

  /** Ownership: `cartItemIds` обязаны существовать И принадлежать `cmd.customerId` (403, «Что сделать» п.2.1). */
  async loadOwnedCartItems(cmd: CheckoutCommand): Promise<readonly CartItemRecord[]> {
    const items = await this.cartRepository.findItemsByIds(cmd.tenantId, cmd.cartItemIds)
    if (items.length !== cmd.cartItemIds.length) {
      throw new ForbiddenError('One or more cart items do not exist for this tenant', {
        checkoutAttemptId: cmd.checkoutAttemptId,
      })
    }
    const cartIds = [...new Set(items.map((item) => item.cartId))]
    const carts = await Promise.all(
      cartIds.map((cartId) => this.cartRepository.findById(cmd.tenantId, cartId)),
    )
    const ownedCartIds = new Set(
      carts.filter((cart) => cart?.customerId === cmd.customerId).map((cart) => cart?.id),
    )
    if (ownedCartIds.size !== cartIds.length) {
      throw new ForbiddenError('Cart items do not belong to the requesting customer', {
        checkoutAttemptId: cmd.checkoutAttemptId,
      })
    }
    return items
  }

  /** SRS-ORD-018 шаг 2 / SRS-ORD-041 — единая точка проверки приостановки, батч по уникальной аптеке. */
  async excludeInactivePharmacies(
    items: readonly CartItemRecord[],
  ): Promise<{ activeItems: readonly CartItemRecord[]; excludedItems: readonly CheckoutExcludedItemDto[] }> {
    const pharmacyIds = [...new Set(items.map((item) => item.pharmacyId))]
    const activeFlags = new Map(
      await Promise.all(
        pharmacyIds.map(async (id) => [id, await this.onboardingFacade.isPharmacyActive(id)] as const),
      ),
    )
    const activeItems = items.filter((item) => activeFlags.get(item.pharmacyId) === true)
    const excludedItems = items
      .filter((item) => activeFlags.get(item.pharmacyId) !== true)
      .map((item) => ({ cartItemId: item.id, reason: PHARMACY_SUSPENDED_REASON }))
    return { activeItems, excludedItems }
  }

  /** Один batch-запрос каталога, переиспользуется Rx-исключением (DTJ-230) И группировкой ниже — без N+1/дублей. */
  async loadSnapshots(items: readonly CartItemRecord[]): Promise<ReadonlyMap<string, MedicineOrderSnapshot>> {
    if (items.length === 0) return new Map()
    const medicineIds = [...new Set(items.map((item) => item.medicineId))]
    return this.catalogFacade.getMedicineSnapshot(medicineIds)
  }
}
