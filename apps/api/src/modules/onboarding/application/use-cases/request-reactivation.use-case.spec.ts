import { describe, expect, it, vi } from 'vitest'
import { ConflictException } from '@nestjs/common'
import { CrossTenantAccessDeniedError } from '@dorutj/contracts'
import { PharmacyAccount } from '@/modules/onboarding/domain/pharmacy-account.entity.js'
import type { PharmacyAccountProps } from '@/modules/onboarding/domain/pharmacy-account-entity.types.js'
import type { PharmacyAccountRepositoryPort } from '@/modules/onboarding/application/ports/pharmacy-account.repository.port.js'
import type { PharmacyVerificationRepositoryPort } from '@/modules/onboarding/application/ports/pharmacy-verification.repository.port.js'
import type { OnboardingReviewLogRepositoryPort } from '@/modules/onboarding/application/ports/onboarding-review-log.repository.port.js'
import { RequestReactivationUseCase } from './request-reactivation.use-case.js'

const PHARMACY_ID = 'pharmacy-1'
const ACTOR = { userId: 'admin-1', chainId: 'chain-1' }

function account(overrides: Partial<PharmacyAccountProps> = {}): PharmacyAccount {
  return PharmacyAccount.restore({
    id: PHARMACY_ID,
    chainId: 'chain-1',
    name: 'Test',
    addressText: 'Dushanbe',
    landmarkTj: null,
    latitude: 38.56,
    longitude: 68.78,
    phone: '+992900000000',
    is24_7: false,
    openingTime: null,
    closingTime: null,
    maxDeliveryRadiusKm: 10,
    licenseNumber: 'L-1',
    licenseIssuingAuthority: null,
    licenseIssueDate: null,
    licenseExpiryDate: null,
    licenseScanUrl: null,
    pharmacistInChargeName: null,
    status: 'suspended',
    suspensionReason: 'license_expired',
    isActive: false,
    submittedAt: null,
    ...overrides,
  })
}

function build(found: PharmacyAccount) {
  const save = vi.fn().mockResolvedValue(undefined)
  const saveVerification = vi.fn().mockResolvedValue(undefined)
  const append = vi.fn().mockResolvedValue(undefined)
  const useCase = new RequestReactivationUseCase(
    { findById: vi.fn().mockResolvedValue(found), save } as unknown as PharmacyAccountRepositoryPort,
    { save: saveVerification } as unknown as PharmacyVerificationRepositoryPort,
    { append } as unknown as OnboardingReviewLogRepositoryPort,
  )
  return { useCase, save, append }
}

describe('RequestReactivationUseCase (SRS-ADM-019)', () => {
  it('pharmacy_admin своей сети: аптека уходит на проверку, кто запросил — в журнале', async () => {
    const { useCase, append } = build(account())

    const result = await useCase.execute({ pharmacyId: PHARMACY_ID, actor: ACTOR })

    expect(result.status).toBe('pending_review')
    expect(append).toHaveBeenCalledWith({
      pharmacyId: PHARMACY_ID,
      action: 'request_reactivation',
      actorUserId: ACTOR.userId,
      reason: null,
      checklistSnapshot: { previousSuspensionReason: 'license_expired' },
    })
  })

  it.each(['chain-2', null])('сеть актёра %s: отказ, ничего не меняется', async (chainId) => {
    const { useCase, save, append } = build(account())

    await expect(
      useCase.execute({ pharmacyId: PHARMACY_ID, actor: { ...ACTOR, chainId } }),
    ).rejects.toBeInstanceOf(CrossTenantAccessDeniedError)
    expect(save).not.toHaveBeenCalled()
    expect(append).not.toHaveBeenCalled()
  })

  it('не приостановленная аптека — конфликт', async () => {
    const { useCase } = build(account({ status: 'active' }))
    await expect(useCase.execute({ pharmacyId: PHARMACY_ID, actor: ACTOR })).rejects.toBeInstanceOf(
      ConflictException,
    )
  })
})
