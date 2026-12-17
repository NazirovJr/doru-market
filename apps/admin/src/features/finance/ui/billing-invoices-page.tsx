// "Снять блокировку" показан только при status='overdue' — эвристика, экран не несёт отдельно pharmacy_chains.status.
import { useEffect, useState, type ChangeEvent, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import {
  BILLING_INVOICE_STATUS_VALUES,
  DEFAULT_BILLING_INVOICE_TYPE_FILTER,
  type BillingInvoiceDto,
} from '@dorutj/contracts'
import { Badge, Button, Input, Modal } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDate, formatIsoDateOrDash, formatSomoni } from '@/shared/lib/format'
import { FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import {
  useBillingInvoices,
  useLiftInvoiceBlock,
  useMarkInvoicePaid,
  type BillingInvoicesFilters,
} from '../api/use-billing-invoices'

const LIFT_BLOCK_ELIGIBLE_STATUS = 'overdue'
const PAYABLE_STATUSES = new Set(['issued', 'overdue'])

function statusTone(status: string): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'paid') return 'success'
  if (status === 'overdue') return 'danger'
  if (status === 'issued') return 'warning'
  return 'neutral'
}

const EMPTY_FILTERS: BillingInvoicesFilters = {
  chainId: undefined,
  invoiceType: DEFAULT_BILLING_INVOICE_TYPE_FILTER,
  status: undefined,
}

export const BillingInvoicesPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [filters, setFilters] = useState<BillingInvoicesFilters>(EMPTY_FILTERS)
  const [chainIdDraft, setChainIdDraft] = useState('')
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly BillingInvoiceDto[]>([])
  const [liftBlockInvoiceId, setLiftBlockInvoiceId] = useState<string | null>(null)

  const query = useBillingInvoices(filters, cursor)

  useEffect(() => {
    setCursor(null)
    setItems([])
  }, [filters])

  useEffect(() => {
    if (query.data === undefined) return
    setItems((prev) => (cursor === null ? query.data.items : [...prev, ...query.data.items]))
  }, [query.data])

  function loadMore(): void {
    if (query.data?.nextCursor != null) {
      setCursor(query.data.nextCursor)
    }
  }

  const columns: readonly DataTableColumn<BillingInvoiceDto>[] = [
    {
      key: 'chain',
      header: t('admin.finance.billing_invoices.column.chain'),
      render: (item) => item.chainName ?? item.chainId,
    },
    {
      key: 'period',
      header: t('admin.finance.billing_invoices.column.period'),
      render: (item) => `${formatIsoDate(item.periodStart)} — ${formatIsoDate(item.periodEnd)}`,
    },
    {
      key: 'total',
      header: t('admin.finance.billing_invoices.column.total'),
      align: 'end',
      render: (item) => formatSomoni(item.totalDiram),
    },
    {
      key: 'status',
      header: t('admin.finance.billing_invoices.column.status'),
      render: (item) => (
        <Badge tone={statusTone(item.status)}>
          {t(`admin.finance.billing_invoices.status.${item.status}`)}
        </Badge>
      ),
    },
    {
      key: 'dueAt',
      header: t('admin.finance.billing_invoices.column.due_at'),
      render: (item) => formatIsoDateOrDash(item.dueAt),
    },
    {
      key: 'actions',
      header: t('admin.finance.billing_invoices.column.actions'),
      render: (item) => (
        <InvoiceActions
          item={item}
          onLiftBlock={() => {
            setLiftBlockInvoiceId(item.id)
          }}
        />
      ),
    },
  ]

  return (
    <PageShell title={t('admin.finance.billing_invoices.title')} testId="billing-invoices-page">
      <form
        className={FILTER_BAR_CLASS}
        data-testid="billing-invoices-filters"
        onSubmit={(e) => {
          e.preventDefault()
          setFilters((prev) => ({
            ...prev,
            chainId: chainIdDraft.trim() === '' ? undefined : chainIdDraft.trim(),
          }))
        }}
      >
        <label className={FIELD_CLASS}>
          {t('admin.finance.billing_invoices.filter.chain_id')}
          <input
            value={chainIdDraft}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setChainIdDraft(e.target.value)
            }}
          />
        </label>
        <label className={FIELD_CLASS}>
          {t('admin.finance.billing_invoices.filter.status')}
          <select
            value={filters.status ?? ''}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => {
              setFilters((prev) => ({ ...prev, status: e.target.value === '' ? undefined : e.target.value }))
            }}
          >
            <option value="">{t('admin.finance.billing_invoices.filter.status_all')}</option>
            {BILLING_INVOICE_STATUS_VALUES.map((status) => (
              <option key={status} value={status}>
                {t(`admin.finance.billing_invoices.status.${status}`)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="primary">
          {t('admin.finance.billing_invoices.filter.apply')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setChainIdDraft('')
            setFilters(EMPTY_FILTERS)
          }}
        >
          {t('admin.finance.billing_invoices.filter.reset')}
        </Button>
      </form>

      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.finance.loading')}
        errorKey="admin.finance.error"
        emptyKey="admin.finance.billing_invoices.empty"
      >
        <DataTable
          ariaLabel={t('admin.finance.billing_invoices.title')}
          columns={columns}
          rows={items}
          getRowKey={(item) => item.id}
          rowTestId="billing-invoice-row"
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.finance.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>

      <LiftInvoiceBlockModal
        invoiceId={liftBlockInvoiceId}
        onClose={() => {
          setLiftBlockInvoiceId(null)
        }}
      />
    </PageShell>
  )
}

interface InvoiceActionsProps {
  readonly item: BillingInvoiceDto
  readonly onLiftBlock: () => void
}

const InvoiceActions = ({ item, onLiftBlock }: InvoiceActionsProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const markPaidMutation = useMarkInvoicePaid()

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {PAYABLE_STATUSES.has(item.status) ? (
          <Button
            variant="primary"
            disabled={markPaidMutation.isPending}
            onClick={() => {
              markPaidMutation.mutate(item.id)
            }}
          >
            {t('admin.finance.billing_invoices.action.mark_paid')}
          </Button>
        ) : null}
        {item.status === LIFT_BLOCK_ELIGIBLE_STATUS ? (
          <Button variant="secondary" onClick={onLiftBlock}>
            {t('admin.finance.billing_invoices.action.lift_block')}
          </Button>
        ) : null}
      </div>
      {markPaidMutation.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {markPaidMutation.error.code === 'CONFLICT'
            ? t('admin.finance.billing_invoices.mark_paid.conflict')
            : t('admin.finance.billing_invoices.mark_paid.error')}
        </p>
      ) : null}
    </div>
  )
}

interface LiftInvoiceBlockModalProps {
  readonly invoiceId: string | null
  readonly onClose: () => void
}

const LIFT_BLOCK_REASON_MIN_LENGTH = 10

const LiftInvoiceBlockModal = ({ invoiceId, onClose }: LiftInvoiceBlockModalProps): ReactElement | null => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [reason, setReason] = useState('')
  const liftBlockMutation = useLiftInvoiceBlock()

  useEffect(() => {
    setReason('')
  }, [invoiceId])

  if (invoiceId === null) {
    return null
  }

  return (
    <Modal
      isOpen
      title={t('admin.finance.billing_invoices.lift_block.title')}
      closeButtonLabel={t('common.close')}
      onClose={onClose}
    >
      <Input
        label={t('admin.finance.billing_invoices.lift_block.reason_label')}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value)
        }}
      />
      <Button
        variant="primary"
        disabled={reason.trim().length < LIFT_BLOCK_REASON_MIN_LENGTH || liftBlockMutation.isPending}
        onClick={() => {
          liftBlockMutation.mutate({ invoiceId, reason: reason.trim() }, { onSuccess: onClose })
        }}
      >
        {t('admin.finance.billing_invoices.lift_block.confirm')}
      </Button>
      {liftBlockMutation.isError ? (
        <p role="alert">{t('admin.finance.billing_invoices.lift_block.error')}</p>
      ) : null}
    </Modal>
  )
}
