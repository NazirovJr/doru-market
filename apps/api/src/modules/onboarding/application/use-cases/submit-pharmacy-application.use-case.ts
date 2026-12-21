/**
 * `SubmitPharmacyApplicationUseCase` (DTJ-065) — публичная подача заявки
 * конкретной аптечной точки (REQ-ONBOARD-2).
 *
 * Логика:
 * - `chainId` передан → заявка в существующую сеть, только от её заявителя или `pharmacy_admin`.
 * - `chainId` НЕ передан (соло-аптека) → СНАЧАЛА `SubmitChainApplicationUseCase`
 *   с параметрами из dto (`legalEntityName` = name, `tinInn` обязателен, и т.д.),
 *   получаем `chainId` созданной сети, далее создаём `PharmacyAccount`.
 *
 * В обоих случаях — `PharmacyAccount.create(cmd, status='draft')` + `save()`.
 * Возвращает `{ id, chainId, status }`, для соло-аптеки ещё `applicationToken` созданной сети.
 */
import { Inject, Injectable } from '@nestjs/common'
import { ConflictException } from '@nestjs/common'
import {
  PharmacyAccount,
  type PharmacyAccountCreateCommand,
} from '@/modules/onboarding/domain/pharmacy-account.entity.js'
import type { AccountUpdate } from '@/modules/onboarding/domain/value-objects/pharmacy-account-update.js'
import type { PharmacyAccountRepositoryPort } from '@/modules/onboarding/application/ports/pharmacy-account.repository.port.js'
import { PHARMACY_ACCOUNT_REPOSITORY } from '@/modules/onboarding/application/ports/pharmacy-account.repository.port.js'
import {
  ApplicationAccessService,
  type ApplicationAccess,
} from '@/modules/onboarding/application/services/application-access.service.js'
import {
  SubmitChainApplicationUseCase,
  type SubmitChainApplicationInput,
} from './submit-chain-application.use-case.js'

export interface SubmitPharmacyApplicationInput {
  readonly id: string
  readonly chainId: string | null
  /** Для соло-аптеки обязателен. */
  readonly tinInn: string | undefined
  readonly name: string
  readonly addressText: string
  readonly landmarkTj: string | null
  readonly latitude: number
  readonly longitude: number
  readonly phone: string
  readonly isOpen247: boolean
  readonly openingTime: string | null
  readonly closingTime: string | null
  readonly licenseNumber: string
  readonly licenseIssuingAuthority: string | null
  readonly licenseIssueDate: Date | null
  readonly licenseExpiryDate: Date
  readonly licenseScanUrl: string | null
  readonly pharmacistInChargeName: string
  readonly access: ApplicationAccess
}

export interface SubmitPharmacyApplicationResult {
  readonly id: string
  readonly chainId: string
  readonly status: string
  readonly applicationToken?: string
}

interface ResolvedChain {
  readonly chainId: string
  readonly applicationToken?: string
}

@Injectable()
export class SubmitPharmacyApplicationUseCase {
  constructor(
    @Inject(PHARMACY_ACCOUNT_REPOSITORY)
    private readonly pharmacyAccountRepository: PharmacyAccountRepositoryPort,
    // Явный @Inject: без него параметр не попадает в paramtypes и поле остаётся undefined
    // молча — бут не падает, TypeError прилетает на первом вызове (DTJ-001).
    @Inject(SubmitChainApplicationUseCase)
    private readonly submitChainApplication: SubmitChainApplicationUseCase,
    @Inject(ApplicationAccessService) private readonly applicationAccess: ApplicationAccessService,
  ) {}

  async execute(input: SubmitPharmacyApplicationInput): Promise<SubmitPharmacyApplicationResult> {
    const chain = await this.resolveChain(input)
    const cmd: PharmacyAccountCreateCommand = {
      id: input.id,
      chainId: chain.chainId,
      name: input.name,
      addressText: input.addressText,
      latitude: input.latitude,
      longitude: input.longitude,
      phone: input.phone,
      licenseNumber: input.licenseNumber,
      licenseExpiryDate: input.licenseExpiryDate,
    }
    // create() принимает только ядро заявки — остальное применяется через доменный updateApplication.
    const account = PharmacyAccount.create(cmd).updateApplication(toApplicationUpdate(input))
    await this.pharmacyAccountRepository.save(account)
    return { id: account.id, status: account.status, ...chain }
  }

  /** Соло-аптека: создаём PharmacyChain «на лету» через существующий use case. */
  private async resolveChain(input: SubmitPharmacyApplicationInput): Promise<ResolvedChain> {
    if (input.chainId !== null) {
      await this.applicationAccess.assertCanManageChainId(input.chainId, input.access)
      return { chainId: input.chainId }
    }
    if (input.tinInn === undefined || input.tinInn.length === 0) {
      throw new ConflictException('tinInn is required for solo pharmacy application')
    }
    const chainInput: SubmitChainApplicationInput = {
      id: globalThis.crypto.randomUUID(),
      legalEntityName: input.name,
      tinInn: input.tinInn,
      directorFullName: input.pharmacistInChargeName,
      contactPhone: input.phone,
      legalAddress: input.addressText,
      isWhitelabelRequested: false,
      access: input.access,
    }
    const chainResult = await this.submitChainApplication.execute(chainInput)
    return { chainId: chainResult.id, applicationToken: chainResult.applicationToken }
  }
}

function toApplicationUpdate(input: SubmitPharmacyApplicationInput): AccountUpdate {
  const hasSchedule = input.isOpen247 || input.openingTime !== null || input.closingTime !== null
  return {
    landmarkTj: input.landmarkTj,
    licenseIssuingAuthority: input.licenseIssuingAuthority,
    licenseIssueDate: input.licenseIssueDate,
    licenseScanUrl: input.licenseScanUrl,
    pharmacistInChargeName: input.pharmacistInChargeName,
    ...(hasSchedule
      ? { is24_7: input.isOpen247, openingTime: input.openingTime, closingTime: input.closingTime }
      : {}),
  }
}
