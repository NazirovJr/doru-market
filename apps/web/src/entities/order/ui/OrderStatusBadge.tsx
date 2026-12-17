import type { ReactElement } from 'react'
import type { OrderStatus } from '@dorutj/contracts'
import { useT } from '@dorutj/i18n'
import { Badge } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { orderStatusLabelKey, orderStatusTone } from '../model/order-status'

export const OrderStatusBadge = ({ status }: { readonly status: OrderStatus }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <span data-testid="order-status-badge" data-status={status}>
      <Badge tone={orderStatusTone(status)}>{t(orderStatusLabelKey(status))}</Badge>
    </span>
  )
}
