/** Список «Мои заказы»: загрузка, ошибка, пустой список и пагинация «Показать ещё». */
import type { ReactElement } from 'react'
import { Link, useNavigate } from 'react-router'
import { formatDate, formatMoney, useT, type Locale, type TranslateFunction } from '@dorutj/i18n'
import type { CustomerOrderListItemDto } from '@dorutj/contracts'
import { Button, Card, EmptyState, ErrorState, Skeleton } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { OrderStatusBadge, useMyOrders } from '@/entities/order'

interface OrderRowProps {
  readonly order: CustomerOrderListItemDto
  readonly locale: Locale
  readonly t: TranslateFunction
}

const OrderRow = ({ order, locale, t }: OrderRowProps): ReactElement => (
  <li data-testid="my-order-row" data-order-id={order.id}>
    <Link to={`/orders/${order.id}`} className="block text-ink no-underline">
      <Card>
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 font-bold break-words">
              {t('customer.orders.list.order_title', { orderNumber: order.orderNumber })}
            </span>
            <OrderStatusBadge status={order.status} />
          </div>
          <span className="text-sm text-ink-muted">
            {formatDate(new Date(order.createdAt))} · {order.pharmacyName ?? t('cart.pharmacy_unknown_name')}
          </span>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-ink-muted">
              {t('customer.orders.list.items_count', { count: order.itemsCount })}
            </span>
            <span className="font-semibold">{formatMoney(order.totalAmountDiram, locale)}</span>
          </div>
        </div>
      </Card>
    </Link>
  </li>
)

const ListSkeleton = (): ReactElement => (
  <div className="flex flex-col gap-3" data-testid="my-orders-loading">
    <Skeleton variant="card" />
    <Skeleton variant="card" />
  </div>
)

export const MyOrdersList = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  const query = useMyOrders()

  if (query.isPending) return <ListSkeleton />
  if (query.isError) {
    return (
      <div data-testid="my-orders-error">
        <ErrorState
          t={t}
          titleKey="ux.error.generic_500"
          onRetry={() => {
            void query.refetch()
          }}
        />
      </div>
    )
  }
  const orders = query.data.pages.flatMap((page) => page.items)
  if (orders.length === 0) {
    return (
      <div data-testid="my-orders-empty">
        <EmptyState
          t={t}
          titleKey="ux.empty.orders"
          ctaLabelKey="customer.orders.list.empty_cta"
          onCtaClick={() => {
            void navigate('/')
          }}
        />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="my-orders-list">
        {orders.map((order) => (
          <OrderRow key={order.id} order={order} locale={locale} t={t} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          loading={query.isFetchingNextPage}
          onClick={() => {
            void query.fetchNextPage()
          }}
          data-testid="my-orders-load-more"
        >
          {t('customer.orders.list.load_more')}
        </Button>
      ) : null}
    </div>
  )
}
