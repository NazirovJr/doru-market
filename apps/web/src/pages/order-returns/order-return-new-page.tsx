/** `/order-returns/new?orderId=` — форма запроса возврата по своему заказу. */
import { useState, type ReactElement } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useT } from '@dorutj/i18n'
import { ErrorState, Skeleton } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import { useMyOrder } from '@/entities/order'
import { LoginRequired } from '@/features/customer-orders'
import { RequestReturnForm } from '@/features/order-returns/ui/RequestReturnForm'

const OrderReturnNewPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [searchParams] = useSearchParams()
  const orderId = searchParams.get('orderId') ?? undefined
  const isAuthenticated = useAuthStore((state) => state.accessToken !== null)
  const order = useMyOrder(orderId, { enabled: isAuthenticated })
  const [submitted, setSubmitted] = useState(false)

  const backHref = orderId === undefined ? '/orders' : `/orders/${orderId}`
  let body: ReactElement
  if (!isAuthenticated) {
    body = <LoginRequired />
  } else if (orderId === undefined) {
    body = <p role="status" className="m-0 text-sm text-ink-muted" data-testid="order-return-missing-order">{t('customer.order_returns.missing_order')}</p>
  } else if (order.isPending) {
    body = <Skeleton variant="card" />
  } else if (order.isError) {
    body = <ErrorState t={t} titleKey="ux.error.generic_500" onRetry={() => { void order.refetch() }} />
  } else {
    body = <RequestReturnForm orderId={orderId} orderStatus={order.data.status} onSuccess={() => { setSubmitted(true) }} />
  }

  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-4 p-4" data-testid="order-return-new-page">
      <Link to={backHref} className="text-sm text-brand-primary">{t('customer.order_returns.back_to_order')}</Link>
      <h1 className="m-0 text-lg font-semibold text-ink">{t('customer.order_returns.page_title')}</h1>
      {submitted ? null : body}
      {submitted ? <p role="status" className="m-0 text-sm text-ink" data-testid="order-return-submitted">{t('customer.returns.form.success')}</p> : null}
    </section>
  )
}

export default OrderReturnNewPage
