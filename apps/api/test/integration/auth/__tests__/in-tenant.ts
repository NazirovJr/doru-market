import { TenantContext } from '@/common/context/tenant-context.js'

/**
 * Выполняет запросы так, будто они пришли на домен указанного тенанта (в проде это делает
 * `TenantResolutionMiddleware`). Без Bearer-токена harness иначе относит запрос к нейтральному тенанту,
 * а вход по OTP ищет учётку только в тенанте домена (SRS-API-017).
 */
export function inTenant<T>(tenantId: string, run: () => Promise<T>): Promise<T> {
  const store = TenantContext.forTenant({
    tenantId,
    slug: `test-${tenantId}`,
    chainId: null,
    isNeutral: false,
  })
  return TenantContext.run(store, run)
}
