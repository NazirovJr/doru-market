// Общий для двух фич ключ — горизонтальные импорты между фичами запрещены.
export const INVENTORY_LIST_QUERY_KEY = ['inventory', 'list'] as const

/** `?pharmacyId=` для сетевого `pharmacy_admin` (токен без аптеки); `null` — путь без изменений. */
export function withPharmacyQuery(path: string, pharmacyId: string | null): string {
  return pharmacyId === null ? path : `${path}?pharmacyId=${encodeURIComponent(pharmacyId)}`
}
