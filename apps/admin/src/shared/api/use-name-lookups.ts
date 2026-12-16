// Названия тенантов и аптек для таблиц, где API отдаёт только id. Берём из списков, которые админка и так
// загружает (тенанты, аптеки), без новых эндпоинтов; пока список не пришёл или id в него не попал, UI показывает короткий id.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { PharmacyAccountAdminSummaryDto, TenantSummaryDto } from '@dorutj/contracts'
import { useTenantsList } from '@/features/tenants/api/use-tenants'
import {
  fetchPharmacyAccountsPage,
  type PharmacyAccountsFilters,
} from '@/features/pharmacies-crud/api/use-pharmacy-accounts'

const LOOKUP_LIMIT = 100
const NO_FILTERS: PharmacyAccountsFilters = { status: undefined, chainId: undefined, name: undefined }

export type NameLookup = (id: string) => string | undefined

function toLookup(entries: readonly (readonly [string, string | undefined])[]): NameLookup {
  const map = new Map<string, string>()
  for (const [id, name] of entries) {
    if (typeof name === 'string' && name !== '') map.set(id, name)
  }
  return (id) => map.get(id)
}

export function useTenantNames(): NameLookup {
  const { data } = useTenantsList()
  return useMemo(() => {
    const tenants: readonly TenantSummaryDto[] = Array.isArray(data) ? data : []
    return toLookup(tenants.map((tenant) => [tenant.id, tenant.brandName] as const))
  }, [data])
}

export function usePharmacyNames(): NameLookup {
  const { data } = useQuery({
    queryKey: ['admin', 'name-lookup', 'pharmacies'],
    queryFn: () => fetchPharmacyAccountsPage(NO_FILTERS, { cursor: null, limit: LOOKUP_LIMIT }),
    staleTime: 60_000,
    retry: false,
  })
  return useMemo(() => {
    const pharmacies: readonly PharmacyAccountAdminSummaryDto[] = Array.isArray(data?.items) ? data.items : []
    return toLookup(pharmacies.map((pharmacy) => [pharmacy.id, pharmacy.name] as const))
  }, [data])
}
