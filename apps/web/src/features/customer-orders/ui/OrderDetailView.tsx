/** Карточка заказа покупателя: статус и таймлайн, позиции, аптека, оплата и действия. */
import type { ReactElement, ReactNode } from 'react'
import { Link } from 'react-router'
import type { CustomerOrderDetailDto } from '@dorutj/contracts'
import { formatDate, formatMoney, useT, type Locale, type TranslateFunction } from '@dorutj/i18n'
import { Card, EmptyState, ErrorState, OrderTimeline, Skeleton, type OrderTimelineStep } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { isFinalOrderStatus, orderStatusLabelKey, OrderStatusBadge, useMyOrder } from '@/entities/order'
import { OrderActions } from './OrderActions'

const NOT_FOUND_STATUS = 404

export interface OrderDetailViewProps {
  readonly orderId: string
  readonly supportSlot?: ReactNode
}

function buildTimelineSteps(
  order: CustomerOrderDetailDto,
  t: TranslateFunction,
): readonly OrderTimelineStep[] {
  const last = order.statusHistory.length - 1
  return order.statusHistory.map((entry, index) => ({
    status: entry.status,
    label: t(orderStatusLabelKey(entry.status)),
    timestamp: new Date(entry.at),
    isCompleted: index < last || isFinalOrderStatus(entry.status),
    isCurrent: index === last && !isFinalOrderStatus(entry.status),
  }))
}

const Section = ({
  title,
  children,
  testId,
}: {
  readonly title: string
  readonly children: ReactNode
  readonly testId: string
}): ReactElement => (
  <Card>
    <section className="flex flex-col gap-2" data-testid={testId}>
      <h2 className="m-0 text-base font-semibold text-ink">{title}</h2>
      {children}
    </section>
  </Card>
)

const Row = ({
  label,
  value,
  strong = false,
}: {
  readonly label: string
  readonly value: string
  readonly strong?: boolean
}): ReactElement => (
  <div
    className={`flex items-baseline justify-between gap-3 text-sm ${strong ? 'font-semibold text-ink' : 'text-ink-muted'}`}
  >
    <span>{label}</span>
    <span className="text-right text-ink">{value}</span>
  </div>
)

const ItemsSection = ({
  order,
  locale,
  t,
}: {
  readonly order: CustomerOrderDetailDto
  readonly locale: Locale
  readonly t: TranslateFunction
}): ReactElement => (
  <Section title={t('customer.orders.detail.items_title')} testId="order-items">
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {order.items.map((item) => (
        <li
          key={item.id}
          className="flex items-baseline justify-between gap-3 text-sm"
          data-testid="order-item-row"
        >
          <span className="min-w-0 flex-1 break-words text-ink">{item.medicineName}</span>
          <span className="shrink-0 text-ink-muted">
            {t('customer.orders.detail.item_line', {
              quantity: item.quantity,
              price: formatMoney(item.unitPriceDiram, locale),
            })}
          </span>
        </li>
      ))}
    </ul>
    <Row label={t('customer.orders.detail.subtotal')} value={formatMoney(order.itemsTotalDiram, locale)} />
    <Row
      label={t('customer.orders.detail.delivery_fee')}
      value={formatMoney(order.deliveryFeeDiram, locale)}
    />
    <Row
      label={t('customer.orders.detail.total')}
      value={formatMoney(order.totalAmountDiram, locale)}
      strong
    />
  </Section>
)

const DetailContent = ({
  order,
  supportSlot,
}: {
  readonly order: CustomerOrderDetailDto
  readonly supportSlot: ReactNode
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <div className="flex flex-col gap-4" data-testid="order-detail">
      <header className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <h1 className="m-0 text-[22px] leading-tight font-extrabold tracking-tight text-ink">
            {t('customer.orders.detail.title', { orderNumber: order.orderNumber })}
          </h1>
          <OrderStatusBadge status={order.status} />
        </div>
        <span className="text-sm text-ink-muted">
          {t('customer.orders.detail.created_at', { date: formatDate(new Date(order.createdAt)) })}
        </span>
      </header>
      <OrderActions orderId={order.id} actions={order.actions} supportSlot={supportSlot} />
      <Section title={t('customer.orders.detail.timeline_title')} testId="order-timeline">
        <OrderTimeline steps={buildTimelineSteps(order, t)} />
      </Section>
      <ItemsSection order={order} locale={locale} t={t} />
      {order.pharmacy === null ? null : (
        <Section title={t('customer.orders.detail.pharmacy_title')} testId="order-pharmacy">
          <p className="m-0 text-sm font-semibold text-ink">{order.pharmacy.name}</p>
          <p className="m-0 text-sm text-ink-muted">{order.pharmacy.address}</p>
          <a href={`tel:${order.pharmacy.phone}`} className="text-sm text-brand-primary">
            {order.pharmacy.phone}
          </a>
        </Section>
      )}
      <Section title={t('customer.orders.detail.delivery_address')} testId="order-delivery">
        <p className="m-0 break-words text-sm text-ink">{order.deliveryAddress}</p>
      </Section>
      <Section title={t('customer.orders.detail.payment_title')} testId="order-payment">
        <p className="m-0 text-sm text-ink">{t(`checkout.payment.${order.paymentMethod}`)}</p>
      </Section>
    </div>
  )
}

export const OrderDetailView = ({ orderId, supportSlot }: OrderDetailViewProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const query = useMyOrder(orderId)

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3" data-testid="order-detail-loading">
        <Skeleton variant="text" />
        <Skeleton variant="card" />
        <Skeleton variant="card" />
      </div>
    )
  }
  if (query.isError) {
    if (query.error.status === NOT_FOUND_STATUS) {
      return (
        <div data-testid="order-detail-not-found">
          <EmptyState t={t} titleKey="customer.orders.detail.not_found" />
          <Link to="/orders" className="block text-center text-sm text-brand-primary">
            {t('customer.orders.detail.back')}
          </Link>
        </div>
      )
    }
    return (
      <div data-testid="order-detail-error">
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
  return <DetailContent order={query.data} supportSlot={supportSlot} />
}
