import { InternalServerErrorException } from '@nestjs/common'
import { ErrorCode } from '@dorutj/contracts'
import { TenantContext } from '@/common/context/tenant-context.js'

/**
 * 1:1 с `AdminPaymentOverrideController.resolveTenantId`/`get-order-ledger.controller.ts` —
 * `TenantContext` (подомен-мидлварь, `TenantScopeGuard`), НЕ `claims.tenantId`: `super_admin`
 * входит во ВСЕ `@Roles(...)` наборы этого контроллера, а его `claims.tenantId` ВСЕГДА `null`
 * (`AuthGuard` JSDoc «super_admin exempt — can operate cross-tenant») — тенант этого запроса
 * резолвлен из поддомена независимо от роли актора.
 */
export function resolveTenantId(): string {
  const store = TenantContext.get()
  if (store?.tenantId === undefined || store.tenantId === null) {
    throw new InternalServerErrorException({
      code: ErrorCode.INTERNAL_ERROR,
      message: 'tenant context not resolved (TenantScopeGuard should have rejected earlier)',
    })
  }
  return store.tenantId
}
