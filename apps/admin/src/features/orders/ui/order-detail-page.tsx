// Общий READ-ONLY экран super_admin (полный доступ) и pharmacy_admin (своя сеть) — секция действий условно НЕ монтируется, не CSS-скрытие.
import { useState, type ReactElement } from 'react'
import { useParams } from 'react-router'
import { formatMoney, useT } from '@dorutj/i18n'
import { Badge, Button, OrderTimeline, type OrderTimelineStep } from '@dorutj/ui'
import type { OrderDetailAdminDto } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { ADMIN_LOCALE } from '@/shared/config/locale'
import { getCurrentRole } from '@/shared/auth/current-role'
import { useOrderDetailAdmin } from '../api/use-orders-admin'
import { formatIsoDateTime } from '@/shared/lib/format'
import { CARD_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable } from '@/shared/ui/data-table'
import { PageShell } from '@/shared/ui/page-shell'
import { ORDER_STATUS_BADGE_TONE } from './order-status.constants'
import { PaymentOverrideModal } from './payment-override-modal'
import { ForceCancelModal } from './force-cancel-modal'

function formatSomoni(diram: number): string {
  return formatMoney(diram, ADMIN_LOCALE)
}

export const OrderDetailPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { id } = useParams<{ id: string }>()
  const query = useOrderDetailAdmin(id ?? null)
  const role = getCurrentRole()

  return (
    <PageShell title={t('admin.order_detail.title')} testId="order-detail-page">
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={false}
        loadingLabel={t('admin.order_detail.loading')}
        errorKey="admin.order_detail.error"
        emptyKey="admin.order_detail.error"
        skeleton="cards"
      >
        {query.data !== undefined ? (
          <div className="flex flex-col gap-4">
            <OrderSummarySection order={query.data} />
            <TimelineSection order={query.data} />
            <EscrowSection order={query.data} />
            <PayoutSection order={query.data} />
            <PrescriptionSection order={query.data} />
            {/* DTJ-356 — payment-override/force-cancel, ТОЛЬКО super_admin. Компонент не монтируется вовсе для остальных ролей (не CSS-скрытие). */}
            {role === 'super_admin' ? <OrderAdminActionsSection orderId={query.data.id} /> : null}
          </div>
        ) : null}
      </DataState>
    </PageShell>
  )
}

const DL_CLASS =
  'grid grid-cols-[minmax(0,12rem)_1fr] gap-x-4 gap-y-2 text-sm [&_dt]:text-ink-muted [&_dd]:break-all [&_dd]:text-ink'
const SECTION_TITLE_CLASS = 'mb-3 text-lg font-semibold text-ink'

const OrderSummarySection = ({ order }: { readonly order: OrderDetailAdminDto }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <dl data-testid="order-detail-summary" className={`${CARD_CLASS} ${DL_CLASS}`}>
      <dt>{t('admin.order_detail.field.order_number')}</dt>
      <dd>{order.orderNumber}</dd>
      <dt>{t('admin.order_detail.field.status')}</dt>
      <dd>
        <Badge tone={ORDER_STATUS_BADGE_TONE[order.status] ?? 'neutral'}>
          {t(`admin.orders.status.${order.status}`)}
        </Badge>
      </dd>
      <dt>{t('admin.order_detail.field.tenant')}</dt>
      <dd>{order.tenantId}</dd>
      <dt>{t('admin.order_detail.field.pharmacy')}</dt>
      <dd>{order.pharmacyId}</dd>
      <dt>{t('admin.order_detail.field.customer')}</dt>
      <dd>{order.customerId}</dd>
      <dt>{t('admin.order_detail.field.payment_method')}</dt>
      <dd>{t(`admin.order_detail.payment_method.${order.paymentMethod}`)}</dd>
      <dt>{t('admin.order_detail.field.total_amount')}</dt>
      <dd>{formatSomoni(order.totalAmountDiram)}</dd>
    </dl>
  )
}

const TimelineSection = ({ order }: { readonly order: OrderDetailAdminDto }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const steps: readonly OrderTimelineStep[] = [
    {
      status: 'created',
      label: t('admin.order_detail.timeline.created'),
      timestamp: new Date(order.timeline.createdAt),
      isCompleted: true,
      isCurrent: order.timeline.processingStartedAt === null,
    },
    {
      status: 'processing_started',
      label: t('admin.order_detail.timeline.processing_started'),
      timestamp:
        order.timeline.processingStartedAt === null ? null : new Date(order.timeline.processingStartedAt),
      isCompleted: order.timeline.processingStartedAt !== null,
      isCurrent: order.status === 'processing',
    },
    {
      status: 'picked_up',
      label: t('admin.order_detail.timeline.picked_up'),
      timestamp: order.timeline.pickedUpAt === null ? null : new Date(order.timeline.pickedUpAt),
      isCompleted: order.timeline.pickedUpAt !== null,
      isCurrent: order.status === 'picked_up',
    },
    {
      status: 'delivered',
      label: t('admin.order_detail.timeline.delivered'),
      timestamp: order.timeline.deliveredAt === null ? null : new Date(order.timeline.deliveredAt),
      isCompleted: order.timeline.deliveredAt !== null,
      isCurrent: order.status === 'delivered',
    },
  ]
  return (
    <section data-testid="order-detail-timeline" className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>{t('admin.order_detail.section.timeline')}</h2>
      <OrderTimeline steps={steps} />
    </section>
  )
}

const EscrowSection = ({ order }: { readonly order: OrderDetailAdminDto }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <section data-testid="order-detail-escrow" className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>{t('admin.order_detail.section.escrow')}</h2>
      {order.escrowLedger === null ? (
        <p data-testid="order-detail-escrow-not-applicable">
          {t('admin.order_detail.escrow.not_applicable')}
        </p>
      ) : order.escrowLedger.length === 0 ? (
        <p>{t('admin.order_detail.escrow.empty')}</p>
      ) : (
        <DataTable
          ariaLabel={t('admin.order_detail.section.escrow')}
          rows={order.escrowLedger}
          getRowKey={(_, index) => String(index)}
          rowTestId="order-detail-escrow-row"
          columns={[
            {
              key: 'entryType',
              header: t('admin.order_detail.column.entry_type'),
              render: (e) => e.entryType,
            },
            {
              key: 'direction',
              header: t('admin.order_detail.column.direction'),
              render: (e) => e.direction,
            },
            {
              key: 'amount',
              header: t('admin.order_detail.column.amount'),
              align: 'end',
              render: (e) => formatSomoni(e.amountDiram),
            },
            {
              key: 'createdAt',
              header: t('admin.order_detail.column.created_at'),
              render: (e) => formatIsoDateTime(e.createdAt),
            },
          ]}
        />
      )}
    </section>
  )
}

const PayoutSection = ({ order }: { readonly order: OrderDetailAdminDto }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const payout = order.payoutSchedule
  return (
    <section data-testid="order-detail-payout" className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>{t('admin.order_detail.section.payout')}</h2>
      {payout === null ? (
        <p>{t('admin.order_detail.payout.none')}</p>
      ) : (
        <dl className={DL_CLASS}>
          <dt>{t('admin.order_detail.payout.field.gross')}</dt>
          <dd>{formatSomoni(payout.grossAmountDiram)}</dd>
          <dt>{t('admin.order_detail.payout.field.commission')}</dt>
          <dd>{formatSomoni(payout.commissionDiram)}</dd>
          <dt>{t('admin.order_detail.payout.field.net')}</dt>
          <dd>{formatSomoni(payout.netAmountDiram)}</dd>
          <dt>{t('admin.order_detail.payout.field.status')}</dt>
          <dd>{payout.status}</dd>
        </dl>
      )}
    </section>
  )
}

const PrescriptionSection = ({ order }: { readonly order: OrderDetailAdminDto }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const meta = order.prescriptionMeta
  return (
    <section data-testid="order-detail-prescription" className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>{t('admin.order_detail.section.prescription')}</h2>
      {meta === null ? (
        <p>{t('admin.order_detail.prescription.none')}</p>
      ) : (
        <>
          <p>{t('admin.order_detail.prescription.status_label', { status: meta.status })}</p>
          {/* TODO(DTJ-376): подключить обработчик показа изображения рецепта (SRS-DOM-155в — отдельный клик с явной причиной/аудитом). Кнопка физически неактивна до готовности того тикета. */}
          <button
            type="button"
            disabled
            data-testid="order-detail-prescription-show-image"
            className="mt-2 min-h-9 rounded-sm border border-line px-3 text-sm text-ink-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t('admin.order_detail.prescription.show_image')}
          </button>
        </>
      )}
    </section>
  )
}

const OrderAdminActionsSection = ({ orderId }: { readonly orderId: string }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [openModal, setOpenModal] = useState<'payment_override' | 'force_cancel' | null>(null)

  return (
    <section data-testid="order-detail-actions" className={`${CARD_CLASS} flex flex-wrap items-center gap-3`}>
      <h2 className={`${SECTION_TITLE_CLASS} w-full`}>{t('admin.order_detail.section.actions')}</h2>
      <Button
        variant="danger"
        onClick={() => {
          setOpenModal('payment_override')
        }}
        data-testid="open-payment-override-modal"
      >
        {t('admin.order_detail.actions.payment_override.open')}
      </Button>
      <Button
        variant="danger"
        onClick={() => {
          setOpenModal('force_cancel')
        }}
        data-testid="open-force-cancel-modal"
      >
        {t('admin.order_detail.actions.force_cancel.open')}
      </Button>
      <PaymentOverrideModal
        orderId={orderId}
        isOpen={openModal === 'payment_override'}
        onClose={() => {
          setOpenModal(null)
        }}
      />
      <ForceCancelModal
        orderId={orderId}
        isOpen={openModal === 'force_cancel'}
        onClose={() => {
          setOpenModal(null)
        }}
      />
    </section>
  )
}
