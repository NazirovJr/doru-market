import type { ReactElement } from 'react'
import type { CartItemResponseDto } from '@dorutj/contracts'
import type { TranslateFunction } from '@dorutj/i18n'

export interface PrescriptionNoticeProps {
  readonly items: readonly CartItemResponseDto[]
  /** Есть ли в корзине что-то ещё, что можно заказать, — от этого зависит, что посоветовать. */
  readonly hasOrderableItems: boolean
  readonly t: TranslateFunction
}

export const PrescriptionNotice = ({
  items,
  hasOrderableItems,
  t,
}: PrescriptionNoticeProps): ReactElement | null =>
  items.length === 0 ? null : (
    <div
      role="status"
      data-testid="cart-prescription-notice"
      className="rounded-md border border-line bg-surface p-3 text-sm text-ink"
    >
      <p className="font-semibold">
        {t('cart.prescription.title', { names: items.map((item) => item.medicineTradeName).join(', ') })}
      </p>
      <p className="mt-1 text-ink-muted">
        {t(hasOrderableItems ? 'cart.prescription.partial' : 'cart.prescription.only')}
      </p>
    </div>
  )
