import type { CartItemResponseDto, CartPharmacyGroupDto } from '@dorutj/contracts'

// Рецептурные позиции лежат в корзине, но сервер исключает их из заказа (SRS-ORD-014/015). Клиент
// обязан делить корзину так же: ожидаемая сумма группы с такой позицией внутри не совпадёт с серверной,
// и checkout вернёт ложный `PRICE_OR_STOCK_CHANGED`.

export interface CartSplit {
  readonly orderableItems: readonly CartItemResponseDto[]
  readonly prescriptionItems: readonly CartItemResponseDto[]
  /** Только аптеки, где есть что заказать; подытог — без рецептурных позиций. */
  readonly orderableGroups: readonly CartPharmacyGroupDto[]
}

function sumDiram(items: readonly CartItemResponseDto[]): number {
  return items.reduce((sum, item) => sum + item.priceDiram * item.quantity, 0)
}

function toOrderableGroup(
  group: CartPharmacyGroupDto,
  prescriptionItems: readonly CartItemResponseDto[],
): CartPharmacyGroupDto {
  const excluded = prescriptionItems.filter((item) => item.pharmacyId === group.pharmacyId)
  if (excluded.length === 0) {
    return group
  }
  const excludedMedicineIds = new Set(excluded.map((item) => item.medicineId))
  return {
    ...group,
    items: group.items.filter((line) => !excludedMedicineIds.has(line.medicineId)),
    subtotalDiram: group.subtotalDiram - sumDiram(excluded),
  }
}

export function splitByPrescription(
  items: readonly CartItemResponseDto[],
  groups: readonly CartPharmacyGroupDto[],
): CartSplit {
  const orderableItems = items.filter((item) => !item.isPrescriptionRequired)
  const prescriptionItems = items.filter((item) => item.isPrescriptionRequired)
  const orderablePharmacyIds = new Set(orderableItems.map((item) => item.pharmacyId))
  return {
    orderableItems,
    prescriptionItems,
    orderableGroups: groups
      .filter((group) => orderablePharmacyIds.has(group.pharmacyId))
      .map((group) => toOrderableGroup(group, prescriptionItems)),
  }
}
