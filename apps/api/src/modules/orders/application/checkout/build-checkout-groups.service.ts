import { Inject, Injectable } from '@nestjs/common'
import type { CartItemRecord } from '@/modules/orders/application/cart/ports/cart.repository.port.js'
import {
  SplitCartByPharmacyUseCase,
  type PharmacyGroup,
  type PricedCartLineItem,
} from '@/modules/orders/application/cart/split-cart-by-pharmacy.use-case.js'
import type { MedicineOrderSnapshot } from '@/modules/orders/application/ports/catalog-facade.port.js'
import {
  ONBOARDING_FACADE_PORT,
  type OnboardingFacadePort,
} from '@/modules/orders/application/ports/onboarding-facade.port.js'

const ZERO_DIRAM = 0n

/** Сплит заказываемых строк корзины на группы по аптекам с ценами из снэпшотов каталога. */
@Injectable()
export class BuildCheckoutGroupsService {
  constructor(
    @Inject(ONBOARDING_FACADE_PORT) private readonly onboardingFacade: OnboardingFacadePort,
    @Inject(SplitCartByPharmacyUseCase) private readonly splitCartByPharmacy: SplitCartByPharmacyUseCase,
  ) {}

  /** SRS-ORD-018 шаг 3 — `SplitCartByPharmacyUseCase` (DTJ-223), переиспользован, не продублирован (DoD DTJ-223 №4). */
  async build(
    items: readonly CartItemRecord[],
    snapshots: ReadonlyMap<string, MedicineOrderSnapshot>,
  ): Promise<readonly PharmacyGroup[]> {
    if (items.length === 0) return []
    const pharmacyIds = [...new Set(items.map((item) => item.pharmacyId))]
    const names = await this.onboardingFacade.getPharmacyNames(pharmacyIds)
    const pricedLines: PricedCartLineItem[] = items.map((item) => ({
      medicineId: item.medicineId,
      pharmacyId: item.pharmacyId,
      pharmacyName: names.get(item.pharmacyId) ?? null,
      quantity: item.quantity,
      unitPriceDiram: snapshots.get(item.medicineId)?.unitPriceDiram ?? ZERO_DIRAM,
    }))
    return this.splitCartByPharmacy.execute(pricedLines)
  }
}
