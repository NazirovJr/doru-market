/** Действия над заказом: отмена (с подтверждением), запрос возврата, поддержка. Доступность решает сервер. */
import { useState, type ReactElement, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { CustomerOrderActionsDto } from '@dorutj/contracts'
import { useT } from '@dorutj/i18n'
import { Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { useCancelOrder } from '../api/use-cancel-order'

export interface OrderActionsProps {
  readonly orderId: string
  readonly actions: CustomerOrderActionsDto
  /** Кнопка поддержки предоставляется страницей: фичи не импортируют друг друга. */
  readonly supportSlot?: ReactNode
}

const CancelControl = ({ orderId }: { readonly orderId: string }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [confirming, setConfirming] = useState(false)
  const cancel = useCancelOrder(orderId)

  if (!confirming) {
    return (
      <Button variant="danger" onClick={() => { setConfirming(true) }} data-testid="order-cancel-button">
        {t('customer.orders.action.cancel')}
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-2" role="alertdialog" aria-label={t('customer.orders.action.cancel_confirm_text')} data-testid="order-cancel-confirm">
      <p className="m-0 text-sm text-ink">{t('customer.orders.action.cancel_confirm_text')}</p>
      {cancel.isError ? (
        <p role="alert" className="m-0 text-sm text-brand-danger" data-testid="order-cancel-error">
          {t('customer.orders.action.cancel_failed')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" loading={cancel.isPending} onClick={() => { cancel.mutate() }} data-testid="order-cancel-confirm-yes">
          {t('customer.orders.action.cancel_confirm_yes')}
        </Button>
        <Button variant="ghost" disabled={cancel.isPending} onClick={() => { setConfirming(false) }} data-testid="order-cancel-confirm-no">
          {t('customer.orders.action.cancel_confirm_no')}
        </Button>
      </div>
    </div>
  )
}

export const OrderActions = ({ orderId, actions, supportSlot }: OrderActionsProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  return (
    <div className="flex flex-col gap-3" data-testid="order-actions">
      {actions.canCancel ? <CancelControl orderId={orderId} /> : null}
      {actions.canRequestReturn ? (
        <Button
          variant="secondary"
          onClick={() => { void navigate(`/order-returns/new?orderId=${encodeURIComponent(orderId)}`) }}
          data-testid="order-request-return-button"
        >
          {t('customer.orders.action.request_return')}
        </Button>
      ) : null}
      {supportSlot}
    </div>
  )
}
