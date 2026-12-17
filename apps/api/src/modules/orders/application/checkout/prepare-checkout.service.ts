import { Inject, Injectable } from '@nestjs/common'
import type { CartItemRecord } from '@/modules/orders/application/cart/ports/cart.repository.port.js'
import type { MedicineOrderSnapshot } from '@/modules/orders/application/ports/catalog-facade.port.js'
import { CodPolicyService } from '@/modules/orders/application/policies/cod-policy.service.js'
import { ExcludeUnverifiedRxItemsService } from './exclude-unverified-rx-items.service.js'
import { LoadCheckoutItemsService } from './load-checkout-items.service.js'
import type { CheckoutCommand } from './dto/checkout-command.dto.js'
import type { CheckoutExcludedItemDto } from './dto/checkout-result.dto.js'
import { buildCodPolicyInput, toRxCheckItems } from './checkout.util.js'

export interface PreparedCheckout {
  readonly orderableItems: readonly CartItemRecord[]
  readonly excludedItems: readonly CheckoutExcludedItemDto[]
  readonly snapshots: ReadonlyMap<string, MedicineOrderSnapshot>
}

/**
 * Подготовка checkout до сплита по аптекам (SRS-ORD-018 шаги 1, 2, 4a): ownership, исключение
 * приостановленных аптек и непокрытых Rx, COD-политика. Вынесено из `CheckoutUseCase` (лимит строк).
 */
@Injectable()
export class PrepareCheckoutService {
  constructor(
    @Inject(LoadCheckoutItemsService) private readonly loader: LoadCheckoutItemsService,
    @Inject(ExcludeUnverifiedRxItemsService)
    private readonly excludeUnverifiedRx: ExcludeUnverifiedRxItemsService,
    @Inject(CodPolicyService) private readonly codPolicy: CodPolicyService,
  ) {}

  async prepare(cmd: CheckoutCommand): Promise<PreparedCheckout> {
    const ownedItems = await this.loader.loadOwnedCartItems(cmd)
    const { activeItems, excludedItems: suspendedExclusions } =
      await this.loader.excludeInactivePharmacies(ownedItems)
    const snapshots = await this.loader.loadSnapshots(activeItems)
    const { orderableItems, excludedItems: rxExclusions } = await this.excludeUnverifiedRxItems(
      activeItems,
      snapshots,
      cmd,
    )
    await this.assertCodPolicyIfCash(cmd, orderableItems, snapshots)
    return { orderableItems, excludedItems: [...suspendedExclusions, ...rxExclusions], snapshots }
  }

  /** SRS-ORD-018 шаг 4a (DTJ-230) — Rx-исключение ДО расчёта стоимости; ОДИН вызов порта на весь набор. */
  private async excludeUnverifiedRxItems(
    items: readonly CartItemRecord[],
    snapshots: ReadonlyMap<string, MedicineOrderSnapshot>,
    cmd: CheckoutCommand,
  ): Promise<{
    orderableItems: readonly CartItemRecord[]
    excludedItems: readonly CheckoutExcludedItemDto[]
  }> {
    const { orderable, excluded } = await this.excludeUnverifiedRx.exclude(
      toRxCheckItems(items, snapshots),
      cmd.prescriptionIds,
      cmd.customerId,
    )
    const orderableIds = new Set(orderable.map((item) => item.cartItemId))
    return {
      orderableItems: items.filter((item) => orderableIds.has(item.id)),
      excludedItems: excluded.map((item) => ({ cartItemId: item.cartItemId, reason: item.reason })),
    }
  }

  /**
   * DTJ-229 — РАННЯЯ проверка ДО транзакции группы (whole-checkout-level 422, `CodPolicyService`
   * JSDoc): агрегат ПО ВСЕМ заказываемым позициям (после Rx-исключения), приблизительная сумма
   * без доставки (доставка сейчас всегда `0`, известный пробел `CalculateOrderCostService`
   * JSDoc — `pharmacyGeoPoint` структурно недоступен, см. `OnboardingFacadePort`) — домен
   * (`validateCodEligibility`) остаётся точным последним рубежом НА КАЖДУЮ группу отдельно.
   */
  private async assertCodPolicyIfCash(
    cmd: CheckoutCommand,
    items: readonly CartItemRecord[],
    snapshots: ReadonlyMap<string, MedicineOrderSnapshot>,
  ): Promise<void> {
    if (cmd.paymentMethod !== 'cash_courier' || items.length === 0) {
      return
    }
    const { codItems, totalAmountDiram } = buildCodPolicyInput(items, snapshots)
    await this.codPolicy.isCodAllowed(codItems, totalAmountDiram, cmd.tenantId)
  }
}
