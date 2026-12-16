import { useEffect, useState, type ChangeEvent, type ReactElement } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import { Button } from '@dorutj/ui'
import { PAYOUT_SCHEDULE_STATUS_VALUES, type FinancePayoutScheduleEntryDto } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDateOrDash, formatSomoni } from '@/shared/lib/format'
import { FIELD_CLASS, FILTER_BAR_CLASS, LINK_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { usePayoutSchedule, type PayoutScheduleFilters } from '../api/use-finance-ledger'

const EMPTY_FILTERS: PayoutScheduleFilters = { status: undefined, pharmacyId: undefined }

export const PayoutSchedulePage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [filters, setFilters] = useState<PayoutScheduleFilters>(EMPTY_FILTERS)
  const [pharmacyIdDraft, setPharmacyIdDraft] = useState('')
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly FinancePayoutScheduleEntryDto[]>([])

  const query = usePayoutSchedule(filters, cursor)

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

  const columns: readonly DataTableColumn<FinancePayoutScheduleEntryDto>[] = [
    {
      key: 'order',
      header: t('admin.finance.payout_schedule.column.order'),
      render: (row) => (
        <Link className={LINK_CLASS} to={`/admin/orders/${row.orderId}`}>
          {row.orderNumber}
        </Link>
      ),
    },
    {
      key: 'pharmacy',
      header: t('admin.finance.payout_schedule.column.pharmacy'),
      render: (row) => row.pharmacyId,
    },
    {
      key: 'gross',
      header: t('admin.finance.payout_schedule.column.gross'),
      align: 'end',
      render: (row) => formatSomoni(row.grossAmountDiram),
    },
    {
      key: 'commission',
      header: t('admin.finance.payout_schedule.column.commission'),
      align: 'end',
      render: (row) => formatSomoni(row.commissionDiram),
    },
    {
      key: 'net',
      header: t('admin.finance.payout_schedule.column.net'),
      align: 'end',
      render: (row) => formatSomoni(row.netAmountDiram),
    },
    {
      key: 'status',
      header: t('admin.finance.payout_schedule.column.status'),
      render: (row) => t(`admin.finance.payout_schedule.status.${row.status}`),
    },
    {
      key: 'dueAt',
      header: t('admin.finance.payout_schedule.column.due_at'),
      render: (row) => formatIsoDateOrDash(row.dueAt),
    },
    {
      key: 'paidAt',
      header: t('admin.finance.payout_schedule.column.paid_at'),
      render: (row) => formatIsoDateOrDash(row.paidAt),
    },
  ]

  return (
    <PageShell title={t('admin.finance.payout_schedule.title')} testId="payout-schedule-page">
      <form
        className={FILTER_BAR_CLASS}
        data-testid="payout-schedule-filters"
        onSubmit={(e) => {
          e.preventDefault()
          setFilters((prev) => ({
            ...prev,
            pharmacyId: pharmacyIdDraft.trim() === '' ? undefined : pharmacyIdDraft.trim(),
          }))
        }}
      >
        <label className={FIELD_CLASS}>
          {t('admin.finance.payout_schedule.filter.status')}
          <select
            value={filters.status ?? ''}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => {
              setFilters((prev) => ({ ...prev, status: e.target.value === '' ? undefined : e.target.value }))
            }}
          >
            <option value="">{t('admin.finance.payout_schedule.filter.status_all')}</option>
            {PAYOUT_SCHEDULE_STATUS_VALUES.map((status) => (
              <option key={status} value={status}>
                {t(`admin.finance.payout_schedule.status.${status}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD_CLASS}>
          {t('admin.finance.payout_schedule.filter.pharmacy_id')}
          <input
            value={pharmacyIdDraft}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setPharmacyIdDraft(e.target.value)
            }}
          />
        </label>
        <Button type="submit" variant="primary">
          {t('admin.finance.payout_schedule.filter.apply')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setPharmacyIdDraft('')
            setFilters(EMPTY_FILTERS)
          }}
        >
          {t('admin.finance.payout_schedule.filter.reset')}
        </Button>
      </form>

      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.finance.loading')}
        errorKey="admin.finance.error"
        emptyKey="admin.finance.payout_schedule.empty"
      >
        <DataTable
          ariaLabel={t('admin.finance.payout_schedule.title')}
          columns={columns}
          rows={items}
          getRowKey={(row) => row.orderId}
          rowTestId="payout-schedule-row"
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.finance.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}
