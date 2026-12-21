import { describe, expect, it } from 'vitest'
import type { CartItemResponseDto, CartPharmacyGroupDto } from '@dorutj/contracts'
import { splitByPrescription } from './split-by-prescription'

const item = (id: string, overrides: Partial<CartItemResponseDto> = {}): CartItemResponseDto => ({
  id,
  cartId: 'cart',
  medicineId: `m-${id}`,
  medicineTradeName: id,
  pharmacyId: 'p1',
  pharmacyName: 'Аптека 1',
  quantity: 1,
  priceDiram: 1000,
  availableQuantity: 5,
  isPrescriptionRequired: false,
  addedAt: 'x',
  ...overrides,
})

const group = (
  pharmacyId: string,
  subtotalDiram: number,
  medicineIds: readonly string[],
): CartPharmacyGroupDto => ({
  pharmacyId,
  pharmacyName: pharmacyId,
  subtotalDiram,
  items: medicineIds.map((medicineId) => ({
    medicineId,
    medicineTradeName: medicineId,
    pharmacyId,
    pharmacyName: pharmacyId,
    quantity: 1,
    unitPriceDiram: 1000,
  })),
})

describe('splitByPrescription (SRS-ORD-014/015)', () => {
  it('рецептурная позиция не входит ни в список заказа, ни в подытог своей аптеки', () => {
    const otc = item('otc', { priceDiram: 800, quantity: 2 })
    const rx = item('rx', { priceDiram: 1100, quantity: 2, isPrescriptionRequired: true })
    const split = splitByPrescription([otc, rx], [group('p1', 3800, ['m-otc', 'm-rx'])])

    expect(split.orderableItems).toEqual([otc])
    expect(split.prescriptionItems).toEqual([rx])
    expect(split.orderableGroups).toHaveLength(1)
    expect(split.orderableGroups[0]?.subtotalDiram).toBe(1600)
    expect(split.orderableGroups[0]?.items.map((line) => line.medicineId)).toEqual(['m-otc'])
  })

  it('аптека, где только рецептурное, из заказа выпадает, соседняя не меняется', () => {
    const rx = item('rx', { isPrescriptionRequired: true })
    const other = item('otc', { pharmacyId: 'p2' })
    const secondGroup = group('p2', 1000, ['m-otc'])
    const split = splitByPrescription([rx, other], [group('p1', 1000, ['m-rx']), secondGroup])

    expect(split.orderableGroups).toEqual([secondGroup])
  })
})
