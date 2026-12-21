import { useEffect, useRef } from 'react'
import { trackProductEvent } from '@/shared/analytics/product-events'
import type { AnalogItemDto } from '../api/use-analogs-query'

export function trackAnalogClicked(referenceMedicineId: string, analogMedicineId: string): void {
  trackProductEvent({ eventType: 'analog_clicked', medicineId: analogMedicineId, referenceMedicineId })
}

/**
 * `analog_shown` — один раз на пару «препарат — аналог», пока блок на экране: повторный запрос после
 * выдачи геолокации возвращает те же карточки. `pharmacyId` не передаём намеренно: с ним сервер считал
 * бы экономию внутри одной аптеки, а плашка блока сравнивает самые дешёвые предложения.
 */
export function useTrackAnalogsShown(referenceMedicineId: string, items: readonly AnalogItemDto[]): void {
  const shownPairsRef = useRef(new Set<string>())
  useEffect(() => {
    for (const { medicineId } of items) {
      const pair = `${referenceMedicineId}|${medicineId}`
      if (!shownPairsRef.current.has(pair)) {
        shownPairsRef.current.add(pair)
        trackProductEvent({ eventType: 'analog_shown', medicineId, referenceMedicineId })
      }
    }
  }, [referenceMedicineId, items])
}
