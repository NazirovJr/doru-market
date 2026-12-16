import type { ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'

export interface NewOrderBannerProps {
  readonly orderNumber: string | null
  readonly onDismiss: () => void
}

/** Визуальный канал двойного оповещения (SRS-UX-007/025) — баннер над очередью (контрастные warning-токены, без мигания), независимый от звука (звук мог быть недоступен/заглушён устройством). */
export const NewOrderBanner = ({ orderNumber, onDismiss }: NewOrderBannerProps): ReactElement | null => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  if (orderNumber === null) return null

  return (
    <div
      role="alert"
      data-testid="new-order-banner"
      className="flex items-center justify-between gap-3 rounded-md border border-[var(--brand-warning-border)] bg-[var(--brand-warning-bg)] px-4 py-3 text-sm font-semibold text-[var(--brand-warning-text)]"
    >
      <span>{t('pharmacy.order_queue.new_order_banner.text', { orderNumber })}</span>
      <button
        type="button"
        onClick={onDismiss}
        data-testid="new-order-banner-dismiss"
        className="min-h-[48px] min-w-[48px] rounded-md border border-[var(--brand-warning-border)] bg-surface px-3 text-ink"
      >
        {t('pharmacy.order_queue.new_order_banner.dismiss')}
      </button>
    </div>
  )
}
