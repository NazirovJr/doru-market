/**
 * `RequestReactivationUseCase` (DTJ-074) — единственный легитимный путь
 * `suspended → pending_review`. Домен защищён `AutomaticReactivationForbiddenError`
 * от прямого `activate()` (DTJ-063), этот use case реализует ЕДИНСТВЕННЫЙ
 * разрешённый путь. Доступен только `pharmacy_admin` сети этой аптеки (SRS-ADM-019), решение пишется в
 * `onboarding_review_log`.
 */
import { ConflictException, Inject, Injectable } from '@nestjs/common'
import { CrossTenantAccessDeniedError } from '@dorutj/contracts'
import {
  ONBOARDING_REVIEW_LOG_REPOSITORY,
  type OnboardingReviewLogRepositoryPort,
} from '@/modules/onboarding/application/ports/onboarding-review-log.repository.port.js'
import {
  PHARMACY_ACCOUNT_REPOSITORY,
  type PharmacyAccountRepositoryPort,
} from '@/modules/onboarding/application/ports/pharmacy-account.repository.port.js'
import {
  PHARMACY_VERIFICATION_REPOSITORY,
  type PharmacyVerificationRepositoryPort,
} from '@/modules/onboarding/application/ports/pharmacy-verification.repository.port.js'
import { addBusinessDays } from './submit-chain-for-review.use-case.js'

export interface RequestReactivationInput {
  readonly pharmacyId: string
  readonly actor: { readonly userId: string; readonly chainId: string | null }
}

export interface RequestReactivationResult {
  readonly pharmacyId: string
  readonly status: string
  readonly slaTargetAt: Date
}

@Injectable()
export class RequestReactivationUseCase {
  constructor(
    @Inject(PHARMACY_ACCOUNT_REPOSITORY)
    private readonly pharmacyAccountRepository: PharmacyAccountRepositoryPort,
    @Inject(PHARMACY_VERIFICATION_REPOSITORY)
    private readonly pharmacyVerificationRepository: PharmacyVerificationRepositoryPort,
    @Inject(ONBOARDING_REVIEW_LOG_REPOSITORY)
    private readonly reviewLogRepository: OnboardingReviewLogRepositoryPort,
  ) {}

  async execute(input: RequestReactivationInput): Promise<RequestReactivationResult> {
    const account = await this.pharmacyAccountRepository.findById(input.pharmacyId)
    if (account === null) {
      throw new ConflictException(`PharmacyAccount not found: ${input.pharmacyId}`)
    }
    if (account.chainId !== input.actor.chainId) {
      throw new CrossTenantAccessDeniedError({ pharmacyId: input.pharmacyId })
    }
    if (account.status !== 'suspended') {
      throw new ConflictException(`RequestReactivation requires status='suspended', got '${account.status}'`)
    }
    const now = new Date()
    const reactivated = account.requestReactivation()
    await this.pharmacyAccountRepository.save(reactivated)
    const slaTargetAt = addBusinessDays(now, 2)
    await this.pharmacyVerificationRepository.save({
      pharmacyId: input.pharmacyId,
      verificationStatus: 'pending_review',
      submittedAt: now,
      slaTargetAt,
      reviewReason: 'reactivation',
    })
    await this.reviewLogRepository.append({
      pharmacyId: input.pharmacyId,
      action: 'request_reactivation',
      actorUserId: input.actor.userId,
      reason: null,
      checklistSnapshot: { previousSuspensionReason: account.suspensionReason },
    })
    return { pharmacyId: input.pharmacyId, status: reactivated.status, slaTargetAt }
  }
}
