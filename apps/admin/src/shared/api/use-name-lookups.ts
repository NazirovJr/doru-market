// Названия тенантов и аптек для таблиц, где API отдаёт только id. Берём из списков, которые админка и так
// загружает (тенанты, аптеки), без новых эндпоинтов; пока список не пришёл или id в него не попал, UI показывает короткий id.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { PharmacyAccountAdminSummaryDto, TenantSummaryDto } from '@dorutj/contracts'
import { adminRequest } from '@/shared/api/admin-client'
import { httpGetJsonWithMeta } from '@/shared/api/http-client'
import { getCurrentRole } from '@/shared/auth/current-role'

// Те же эндпоинты, что у списков тенантов и аптек; shared не импортирует features (fe-shared-is-lowest).
const TENANTS_PATH = '/tenants'
const PHARMACY_ACCOUNTS_PATH = '/api/v1/pharmacy-accounts'
const LOOKUP_LIMIT = 100
const LOOKUP_STALE_MS = 60_000

export type NameLookup = (id: string) => string | undefined

function toLookup(entries: readonly (readonly [string, string | undefined])[]): NameLookup {
  const map = new Map<string, string>()
  for (const [id, name] of entries) {
    if (typeof name === 'string' && name !== '') map.set(id, name)
  }
  return (id) => map.get(id)
}

export function useTenantNames(): NameLookup {
  const { data } = useQuery({
    queryKey: ['admin', 'tenants', 'list'], // тот же ключ и форма данных, что у useTenantsList — общий кэш
    queryFn: () =>
      adminRequest<{ data: readonly TenantSummaryDto[] }>(
        `${TENANTS_PATH}?limit=${String(LOOKUP_LIMIT)}`,
      ).then((r) => r.data),
    staleTime: LOOKUP_STALE_MS,
    retry: false,
  })
  return useMemo(() => {
    const tenants: readonly TenantSummaryDto[] = Array.isArray(data) ? data : []
    return toLookup(tenants.map((tenant) => [tenant.id, tenant.brandName] as const))
  }, [data])
}

// pharmacy_admin не может читать общий список (403): ему отдаётся scope=own, как на странице «Мои точки».
// Остальным ролям запрос не отправляется вовсе.
export function usePharmacyNames(): NameLookup {
  const role = getCurrentRole()
  const scope = role === 'pharmacy_admin' ? 'own' : undefined
  const { data } = useQuery({
    queryKey: ['admin', 'name-lookup', 'pharmacies', scope ?? 'all'],
    queryFn: () =>
      httpGetJsonWithMeta<readonly PharmacyAccountAdminSummaryDto[]>(PHARMACY_ACCOUNTS_PATH, {
        limit: String(LOOKUP_LIMIT),
        scope,
      }).then((result) => ({ items: result.data })),
    enabled: role === 'super_admin' || role === 'pharmacy_admin',
    staleTime: LOOKUP_STALE_MS,
    retry: false,
  })
  return useMemo(() => {
    const pharmacies: readonly PharmacyAccountAdminSummaryDto[] = Array.isArray(data?.items) ? data.items : []
    return toLookup(pharmacies.map((pharmacy) => [pharmacy.id, pharmacy.name] as const))
  }, [data])
}
