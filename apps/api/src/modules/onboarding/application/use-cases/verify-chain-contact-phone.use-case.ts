/**
 * `VerifyChainContactPhoneUseCase` (DTJ-064) — OTP-верификация контактного
 * телефона заявки сети. `subject_ref = chainId` (одна заявка — один телефон).
 *
 * Шаги:
 * 1. Загрузить `PharmacyChain` по `chainId` (404 если не найден).
 * 2. `otpPort.verifyCode(...)` — OTP-механизм `auth` (purpose `onboarding_contact`);
 *    throws OtpMismatchError/OtpExpiredError/OtpAttemptsExceededError.
 * 3. `chain.markContactPhoneVerified()` → сохранить.
 * 4. Выдать токен владельца заявки: так заявитель восстанавливает утерянный или истёкший.
 */
import { Inject, Injectable } from '@nestjs/common'
import { NotFoundError } from '@dorutj/contracts'
import { type PharmacyChainRepositoryPort } from '../ports/pharmacy-chain.repository.port.js'
import { PHARMACY_CHAIN_REPOSITORY } from '../ports/pharmacy-chain.repository.port.js'
import { ApplicationAccessService } from '../services/application-access.service.js'
import { OTP_PORT, type OtpPort } from '../ports/otp.port.js'

export interface VerifyChainContactPhoneInput {
  readonly chainId: string
  readonly code: string
  readonly tenantId: string
}

@Injectable()
export class VerifyChainContactPhoneUseCase {
  constructor(
    @Inject(PHARMACY_CHAIN_REPOSITORY)
    private readonly pharmacyChainRepository: PharmacyChainRepositoryPort,
    @Inject(OTP_PORT)
    private readonly otpPort: OtpPort,
    @Inject(ApplicationAccessService) private readonly applicationAccess: ApplicationAccessService,
  ) {}

  async execute(
    input: VerifyChainContactPhoneInput,
  ): Promise<{ id: string; verified: true; applicationToken: string }> {
    const chain = await this.pharmacyChainRepository.findById(input.chainId)
    if (chain === null) {
      throw new NotFoundError({ chainId: input.chainId })
    }
    await this.otpPort.verifyCode({
      chainId: chain.id,
      phone: chain.contactPhone,
      tenantId: input.tenantId,
      code: input.code,
    })
    const verified = chain.markContactPhoneVerified()
    await this.pharmacyChainRepository.save(verified)
    return { id: verified.id, verified: true, applicationToken: this.applicationAccess.issueToken(verified) }
  }
}
