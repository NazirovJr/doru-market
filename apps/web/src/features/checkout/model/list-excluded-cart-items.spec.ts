import { describe, expect, it } from 'vitest'
import type { CartItemResponseDto } from '@dorutj/contracts'
import { listExcludedCartItems } from './list-excluded-cart-items'

const item = (id: string, isPrescriptionRequired: boolean): CartItemResponseDto => ({
  id,
  cartId: 'cart',
  medicineId: `m-${id}`,
  medicineTradeName: `Лекарство ${id}`,
  pharmacyId: 'p1',
  pharmacyName: 'Аптека 1',
  quantity: 1,
  priceDiram: 1000,
  availableQuantity: 5,
  isPrescriptionRequired,
  addedAt: 'x',
})

describe('listExcludedCartItems', () => {
  it('собирает рецептурные позиции и то, что исключил сервер; остальное не показывает', () => {
    const cart = [item('rx', true), item('closed', false), item('plain', false)]
    expect(listExcludedCartItems(cart, [{ cartItemId: 'closed', reason: 'PHARMACY_SUSPENDED' }])).toEqual([
      { cartItemId: 'rx', medicineName: 'Лекарство rx', reason: 'PRESCRIPTION_NOT_VERIFIED' },
      { cartItemId: 'closed', medicineName: 'Лекарство closed', reason: 'PHARMACY_SUSPENDED' },
    ])
  })
})
