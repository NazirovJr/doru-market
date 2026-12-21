import { useState } from 'react'
import type { PharmacyAccountAdminSummaryDto } from '@dorutj/contracts'
import { useAuthStore } from '@/shared/api/auth-store'
import { useChainPharmacies } from '@/features/inventory-bulk/api/use-chain-pharmacies'

/**
 * - `loading` — выясняем, сетевой ли это `pharmacy_admin` (токен без аптеки): до ответа остатки не запрашиваем;
 * - `needs_selection` — сетевой админ, аптека ещё не выбрана: показываем пикер/подсказку, не ошибку API;
 * - `ready` — аптека известна серверу из токена (`pharmacyId === null`) либо выбрана в пикере.
 */
export type InventoryPharmacyScopeStatus = 'loading' | 'needs_selection' | 'ready'

export interface InventoryPharmacyScope {
  readonly status: InventoryPharmacyScopeStatus
  readonly pharmacies: readonly PharmacyAccountAdminSummaryDto[]
  /** Выбранная аптека сети; `null` — скоуп задаёт токен. */
  readonly pharmacyId: string | null
  readonly selectPharmacy: (pharmacyId: string) => void
}

function resolveStatus(input: {
  readonly isChainCandidate: boolean
  readonly isPending: boolean
  readonly hasPicker: boolean
  readonly pharmacyId: string | null
}): InventoryPharmacyScopeStatus {
  if (input.isChainCandidate && input.isPending) return 'loading'
  if (input.hasPicker && input.pharmacyId === null) return 'needs_selection'
  return 'ready'
}

/**
 * Скоуп аптеки страницы остатков (DTJ-441): для сетевого `pharmacy_admin` аптеку выбирает пользователь — тот же
 * источник списка (`GET /pharmacy-accounts?scope=own`), что у Excel-импорта; остальным (список пуст) — по токену.
 */
export function useInventoryPharmacyScope(): InventoryPharmacyScope {
  const role = useAuthStore((state) => state.user?.role)
  const [selected, setSelected] = useState<string | null>(null)
  const isChainCandidate = role === 'pharmacy_admin'
  const chainPharmacies = useChainPharmacies(isChainCandidate)
  const pharmacies = chainPharmacies.data ?? []
  const hasPicker = pharmacies.length > 0
  const pharmacyId = hasPicker ? selected : null
  const status = resolveStatus({
    isChainCandidate,
    isPending: chainPharmacies.isPending,
    hasPicker,
    pharmacyId,
  })
  return { status, pharmacies, pharmacyId, selectPharmacy: setSelected }
}
