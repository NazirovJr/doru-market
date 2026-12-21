import { useCallback } from 'react'
import { useToast } from '@dorutj/ui'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { trackProductEvent } from '@/shared/analytics/product-events'
import { useCartMutations } from '../api/use-cart-mutations'

const DEFAULT_QUANTITY = 1

/** `referenceMedicineId` — препарат, вместо которого выбран аналог: сервер считает по нему экономию. */
export type AddToCart = (medicineId: string, pharmacyId: string, referenceMedicineId?: string) => void

export function useAddToCart(): AddToCart {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const toast = useToast()
  const { addItem } = useCartMutations()
  const { mutate } = addItem

  return useCallback(
    (medicineId, pharmacyId, referenceMedicineId) => {
      mutate(
        { medicineId, pharmacyId, quantity: DEFAULT_QUANTITY },
        {
          onSuccess: () => {
            trackProductEvent({
              eventType: 'added_to_cart',
              medicineId,
              pharmacyId,
              ...(referenceMedicineId === undefined ? {} : { referenceMedicineId }),
            })
            toast.success(t('cart.added_toast'))
          },
          onError: () => toast.error(t('ux.error.generic_500')),
        },
      )
    },
    [mutate, toast, t],
  )
}
