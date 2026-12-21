import { describe, expect, it } from 'vitest'
import { ForbiddenError, NotFoundError } from '@dorutj/contracts'
import { PharmacyChain } from '@/modules/onboarding/domain/pharmacy-chain.entity.js'
import type { OnboardingStatus } from '@/modules/onboarding/domain/value-objects/onboarding-status.vo.js'
import type { PharmacyChainRepositoryPort } from '../ports/pharmacy-chain.repository.port.js'
import { ApplicationAccessService, NO_APPLICATION_ACCESS } from './application-access.service.js'

const CHAIN_ID = 'chain-1'

function chain(status: OnboardingStatus = 'draft'): PharmacyChain {
  const draft = PharmacyChain.create({
    id: CHAIN_ID,
    name: 'Test LLC',
    legalEntityName: 'Test LLC',
    tinInn: '123456789',
    directorFullName: 'Director',
    contactPhone: '+992917123456',
    legalAddress: null,
    isWhitelabelRequested: false,
  })
  return PharmacyChain.restore({ ...draft.props, status })
}

function build(stored: PharmacyChain | null = null): ApplicationAccessService {
  const repository = { findById: () => Promise.resolve(stored) } as unknown as PharmacyChainRepositoryPort
  return new ApplicationAccessService(repository, {
    issue: (subject) => `token:${subject.chainId}`,
    verify: (subject, token) => token === `token:${subject.chainId}`,
  })
}

const withToken = (applicationToken: string) => ({ applicationToken, actor: null })
const withActor = (role: string, chainId: string | null) => ({
  applicationToken: null,
  actor: { role, chainId },
})

describe('ApplicationAccessService', () => {
  it('анонимный запрос и чужой токен отклоняются', () => {
    for (const access of [NO_APPLICATION_ACCESS, withToken('token:other')]) {
      expect(() => {
        build().assertCanManage(chain(), access)
      }).toThrow(ForbiddenError)
    }
  })

  it.each(['draft', 'pending_review', 'changes_requested', 'approved', 'rejected'] as const)(
    'токен заявки действует в статусе %s',
    (status) => {
      expect(() => {
        build().assertCanManage(chain(status), withToken(`token:${CHAIN_ID}`))
      }).not.toThrow()
    },
  )

  it.each(['active', 'suspended', 'terminated'] as const)(
    'после запуска сети (%s) токен заявки не действует',
    (status) => {
      expect(() => {
        build().assertCanManage(chain(status), withToken(`token:${CHAIN_ID}`))
      }).toThrow(ForbiddenError)
    },
  )

  it('pharmacy_admin управляет только своей сетью; другие роли этой сети — нет', () => {
    expect(() => {
      build().assertCanManage(chain('active'), withActor('pharmacy_admin', CHAIN_ID))
    }).not.toThrow()
    for (const access of [
      withActor('pharmacy_admin', 'chain-2'),
      withActor('pharmacy_admin', null),
      withActor('pharmacist', CHAIN_ID),
    ]) {
      expect(() => {
        build().assertCanManage(chain('active'), access)
      }).toThrow(ForbiddenError)
    }
  })

  it('неизвестная сеть — NotFoundError', async () => {
    await expect(build(null).assertCanManageChainId(CHAIN_ID, NO_APPLICATION_ACCESS)).rejects.toBeInstanceOf(
      NotFoundError,
    )
  })
})
