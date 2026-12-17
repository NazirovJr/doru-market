import { describe, expect, it } from 'vitest'
import type { OrderReturn } from '@/modules/returns/application/ports/returns-repository.port.js'
import { toOrderReturnDto } from './order-return.mapper.js'

const COURIER_FEE_DIRAM = 500n

function fakeReturn(): OrderReturn {
  return {
    toSnapshot: () => ({
      id: 'r1',
      orderId: 'o1',
      status: 'return_in_transit',
      reason: { value: 'refused_at_door' },
      disposition: null,
      initiatedBy: 'u1',
      courierId: null,
      courierReturnFeeDiram: { diram: COURIER_FEE_DIRAM },
      packagingIntact: null,
      requestedAt: new Date('2026-01-01T00:00:00.000Z'),
      resolvedAt: null,
    }),
  } as unknown as OrderReturn
}

describe('toOrderReturnDto', () => {
  it('добавляет orderNumber, когда он передан', () => {
    expect(toOrderReturnDto(fakeReturn(), 'DTJ-261214-00001').orderNumber).toBe('DTJ-261214-00001')
  })

  it('без номера поле отсутствует', () => {
    expect('orderNumber' in toOrderReturnDto(fakeReturn())).toBe(false)
  })
})
