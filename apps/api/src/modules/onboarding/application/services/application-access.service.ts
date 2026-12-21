/**
 * Кто может менять заявку сети и её точек через публичные маршруты: заявитель с токеном заявки, пока сеть
 * не запущена, или `pharmacy_admin` этой же сети. После запуска сети токен заявителя больше ничего не открывает.
 */
import { Inject, Injectable } from '@nestjs/common'
import { ForbiddenError, NotFoundError } from '@dorutj/contracts'
import type { PharmacyChain } from '@/modules/onboarding/domain/pharmacy-chain.entity.js'
import type { OnboardingStatus } from '@/modules/onboarding/domain/value-objects/onboarding-status.vo.js'
import {
  PHARMACY_CHAIN_REPOSITORY,
  type PharmacyChainRepositoryPort,
} from '@/modules/onboarding/application/ports/pharmacy-chain.repository.port.js'
import {
  APPLICATION_TOKEN,
  type ApplicationTokenPort,
} from '@/modules/onboarding/application/ports/application-token.port.js'

export interface ApplicationActor {
  readonly role: string
  readonly chainId: string | null
}

/** Чем вызывающий доказывает право на заявку. `NO_APPLICATION_ACCESS` — анонимный запрос. */
export interface ApplicationAccess {
  readonly applicationToken: string | null
  readonly actor: ApplicationActor | null
}

export const NO_APPLICATION_ACCESS: ApplicationAccess = { applicationToken: null, actor: null }

const CHAIN_ADMIN_ROLE = 'pharmacy_admin'
const APPLICANT_CHAIN_STATUSES: ReadonlySet<OnboardingStatus> = new Set([
  'draft',
  'pending_review',
  'changes_requested',
  'approved',
  'rejected',
])

@Injectable()
export class ApplicationAccessService {
  constructor(
    @Inject(PHARMACY_CHAIN_REPOSITORY) private readonly pharmacyChainRepository: PharmacyChainRepositoryPort,
    @Inject(APPLICATION_TOKEN) private readonly applicationToken: ApplicationTokenPort,
  ) {}

  issueToken(chain: PharmacyChain): string {
    return this.applicationToken.issue({ chainId: chain.id, contactPhone: chain.contactPhone })
  }

  async assertCanManageChainId(chainId: string, access: ApplicationAccess): Promise<void> {
    const chain = await this.pharmacyChainRepository.findById(chainId)
    if (chain === null) {
      throw new NotFoundError({ chainId })
    }
    this.assertCanManage(chain, access)
  }

  assertCanManage(chain: PharmacyChain, access: ApplicationAccess): void {
    if (!isChainAdmin(chain, access.actor) && !this.isApplicant(chain, access.applicationToken)) {
      throw new ForbiddenError('Application can be changed only by its owner', { chainId: chain.id })
    }
  }

  private isApplicant(chain: PharmacyChain, token: string | null): boolean {
    if (token === null || !APPLICANT_CHAIN_STATUSES.has(chain.status)) {
      return false
    }
    return this.applicationToken.verify({ chainId: chain.id, contactPhone: chain.contactPhone }, token)
  }
}

function isChainAdmin(chain: PharmacyChain, actor: ApplicationActor | null): boolean {
  return actor !== null && actor.role === CHAIN_ADMIN_ROLE && actor.chainId === chain.id
}
