// Тот же приём, что tenancy-facade.adapter.ts — узкий адаптер поверх чужого репозитория.
import { Inject, Injectable } from '@nestjs/common'
import type { PlatformRole, StaffRole } from '@dorutj/contracts'
import { CLOCK, type Clock } from '@/shared-kernel/index.js'
import {
  AUTH_SESSIONS_REPOSITORY,
  UNIT_OF_WORK,
  USERS_REPOSITORY,
  type AuthSessionsRepository,
  type UnitOfWorkPort,
  type UnitOfWorkTx,
  type User,
  type UsersRepository,
} from '@/modules/auth/index.js'
import {
  IDENTITY_FACADE_PORT,
  type ChangeStaffRoleFacadeCommand,
  type GrantPlatformRoleFacadeCommand,
  type IdentityFacadeActor,
  type IdentityFacadePort,
  type IdentityListPage,
  type IdentityListQuery,
  type RoleChangeResult,
  type UserSummaryView,
} from '@/modules/admin/application/ports/identity-facade.port.js'

@Injectable()
export class IdentityFacadeAdapter implements IdentityFacadePort {
  // eslint-disable-next-line max-params -- NestJS DI: 4 порта в конструкторе, группировка в объект сломала бы токены Nest.
  public constructor(
    @Inject(USERS_REPOSITORY) private readonly usersRepository: UsersRepository,
    @Inject(AUTH_SESSIONS_REPOSITORY) private readonly authSessions: AuthSessionsRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  public async listUsers(query: IdentityListQuery): Promise<IdentityListPage> {
    const page = await this.usersRepository.list({
      filter: {
        ...(query.filter.role !== undefined && { role: query.filter.role }),
        ...(query.filter.roles !== undefined && { roles: query.filter.roles }),
        ...(query.filter.phoneLike !== undefined && { phoneLike: query.filter.phoneLike }),
        ...(query.filter.tenantId !== undefined && { tenantId: query.filter.tenantId }),
        ...(query.filter.chainId !== undefined && { chainId: query.filter.chainId }),
      },
      limit: query.limit,
      cursor: query.cursor ?? null,
    })
    return { items: page.items.map(toSummaryView), nextCursor: page.nextCursor, hasMore: page.hasMore }
  }

  /** [DTJ-364] Для policy-проверок own-scope (staff-accounts) — читает актуальное состояние ДО мутации. */
  public async getUser(userId: string): Promise<UserSummaryView | null> {
    const user = await this.usersRepository.findById(userId)
    return user === null ? null : toSummaryView(user)
  }

  /**
   * Блокировка и отзыв всех сессий — одна транзакция. Порядок важен: UPDATE строки пользователя
   * дожидается начатых входов и refresh'ей (`findActiveByIdForShare`), поэтому отзыв видит и их сессии.
   */
  public async deactivateUser(userId: string, _actor: IdentityFacadeActor): Promise<UserSummaryView | null> {
    const updated = await this.uow.run(async (tx) => {
      const user = await this.usersRepository.setActive(userId, false, tx)
      if (user !== null) {
        await this.authSessions.revokeAllByUserId({
          tx,
          userId,
          reason: 'admin_force',
          now: this.clock.now(),
        })
      }
      return user
    })
    return updated === null ? null : toSummaryView(updated)
  }

  public async changeStaffRole(command: ChangeStaffRoleFacadeCommand): Promise<RoleChangeResult | null> {
    return this.applyRoleChange(command.userId, command.newRole)
  }

  public async grantPlatformRole(command: GrantPlatformRoleFacadeCommand): Promise<RoleChangeResult | null> {
    return this.applyRoleChange(command.userId, command.role, command.tx)
  }

  // previousRole читается ДО setRole — .returning() отдаёт только новое значение строки.
  private async applyRoleChange(
    userId: string,
    role: StaffRole | PlatformRole,
    tx?: UnitOfWorkTx,
  ): Promise<RoleChangeResult | null> {
    const existing = await this.usersRepository.findById(userId, tx)
    if (existing === null) {
      return null
    }
    const updated = await this.usersRepository.setRole(userId, role, tx)
    if (updated === null) {
      return null
    }
    return { user: toSummaryView(updated), previousRole: existing.role }
  }
}

function toSummaryView(user: User): UserSummaryView {
  return {
    id: user.id,
    tenantId: user.tenantId,
    phoneNumber: user.phoneNumber,
    role: user.role,
    fullName: user.fullName,
    isActive: user.isActive,
    createdAt: user.createdAt,
    chainId: user.chainId,
    pharmacyId: user.pharmacyId,
  }
}

export const IDENTITY_FACADE_PORT_PROVIDER = {
  provide: IDENTITY_FACADE_PORT,
  useClass: IdentityFacadeAdapter,
} as const
