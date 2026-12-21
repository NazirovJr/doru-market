import { describe, expect, it } from 'vitest'
import { NoVerifiedPrescriptionsFacadeAdapter } from './no-verified-prescriptions-facade.adapter.js'

describe('NoVerifiedPrescriptionsFacadeAdapter (R1: модуля prescriptions нет)', () => {
  it('isVerifiedFor → false, не бросает: Rx-позиция исключается из checkout, а не роняет его 500', async () => {
    const adapter = new NoVerifiedPrescriptionsFacadeAdapter()
    await expect(adapter.isVerifiedFor()).resolves.toBe(false)
  })
})
