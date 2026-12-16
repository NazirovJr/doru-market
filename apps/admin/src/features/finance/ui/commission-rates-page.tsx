// CommissionRatesPage (DTJ-358) — /admin/finance/commission-rates: список + форма добавления/редактирования ставок platform_fee.
import { useState, type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { type CommissionRateDto, type UpsertCommissionRateDto } from '@dorutj/contracts'
import { Button, Select } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { BPS_PER_PERCENT, CommissionRateForm, categoryOptions } from './commission-rate-form'
import {
  useCommissionRates,
  useUpsertCommissionRate,
  type CommissionRatesFilters,
} from '../api/use-commission-rates'

const EMPTY_FILTERS: CommissionRatesFilters = { tenantId: undefined, chainId: undefined, category: undefined }
const PERCENT_FRACTION_DIGITS = 2

function rateBpsToPercentLabel(rateBps: number): string {
  return `${(rateBps / BPS_PER_PERCENT).toFixed(PERCENT_FRACTION_DIGITS)}%`
}

export const CommissionRatesPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [filters, setFilters] = useState<CommissionRatesFilters>(EMPTY_FILTERS)
  const [categoryFilterDraft, setCategoryFilterDraft] = useState('')
  const [cursor, setCursor] = useState<string | null>(null)
  const [editing, setEditing] = useState<CommissionRateDto | null>(null)
  const [isAdding, setIsAdding] = useState(false)

  const query = useCommissionRates(filters, cursor)
  const upsert = useUpsertCommissionRate()
  const items = query.data?.items ?? []
  const isFormOpen = isAdding || editing !== null

  function applyCategoryFilter(value: string): void {
    setCategoryFilterDraft(value)
    setCursor(null)
    setFilters((prev) => ({ ...prev, category: value === '' ? undefined : value }))
  }

  function handleSubmit(body: UpsertCommissionRateDto): void {
    upsert.mutate({ ...(editing !== null && { id: editing.id }), body })
    setIsAdding(false)
    setEditing(null)
  }

  const categoryFilterValue = categoryFilterDraft === '' ? null : categoryFilterDraft
  const nextCursor = query.data?.nextCursor ?? null

  return (
    <PageShell
      title={t('admin.finance.commission_rates.title')}
      testId="commission-rates-page"
      actions={
        isFormOpen ? undefined : (
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => {
              setIsAdding(true)
            }}
          >
            {t('admin.finance.commission_rates.add_button')}
          </Button>
        )
      }
    >
      <div className="max-w-xs">
        <Select
          label={t('admin.finance.commission_rates.filter.category')}
          value={categoryFilterValue}
          onChange={applyCategoryFilter}
          options={categoryOptions(t)}
          placeholder={t('admin.finance.commission_rates.filter.category_all')}
        />
      </div>

      {isFormOpen ? (
        <CommissionRateForm
          initial={editing}
          onSubmit={handleSubmit}
          onCancel={() => {
            setIsAdding(false)
            setEditing(null)
          }}
          t={t}
        />
      ) : null}

      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0}
        loadingLabel={t('admin.finance.loading')}
        errorKey="admin.finance.error"
        emptyKey="admin.finance.commission_rates.empty"
      >
        <DataTable
          ariaLabel={t('admin.finance.commission_rates.title')}
          columns={buildColumns(t, (rate) => {
            setEditing(rate)
            setIsAdding(false)
          })}
          rows={items}
          getRowKey={(rate) => rate.id}
          rowTestId="commission-rate-row"
        />
        {nextCursor !== null ? (
          <LoadMore
            label={t('admin.finance.load_more')}
            onClick={() => {
              setCursor(nextCursor)
            }}
          />
        ) : null}
      </DataState>
    </PageShell>
  )
}

function buildColumns(
  t: TranslateFunction,
  onEdit: (rate: CommissionRateDto) => void,
): readonly DataTableColumn<CommissionRateDto>[] {
  return [
    {
      key: 'tenant',
      header: t('admin.finance.commission_rates.column.tenant'),
      render: (rate) => rate.tenantId ?? t('admin.finance.commission_rates.global'),
    },
    {
      key: 'chain',
      header: t('admin.finance.commission_rates.column.chain'),
      render: (rate) => rate.chainId ?? '—',
    },
    {
      key: 'category',
      header: t('admin.finance.commission_rates.column.category'),
      render: (rate) =>
        rate.category === null ? '—' : t(`admin.finance.commission_rates.category.${rate.category}`),
    },
    {
      key: 'rate',
      header: t('admin.finance.commission_rates.column.rate'),
      align: 'end',
      render: (rate) => rateBpsToPercentLabel(rate.rateBps),
    },
    {
      key: 'from',
      header: t('admin.finance.commission_rates.column.effective_from'),
      render: (rate) => rate.effectiveFrom,
    },
    {
      key: 'to',
      header: t('admin.finance.commission_rates.column.effective_to'),
      render: (rate) => rate.effectiveTo ?? t('admin.finance.commission_rates.no_end_date'),
    },
    {
      key: 'actions',
      header: t('admin.finance.commission_rates.column.actions'),
      align: 'end',
      render: (rate) => (
        <Button
          type="button"
          variant="ghost"
          size="md"
          onClick={() => {
            onEdit(rate)
          }}
        >
          {t('admin.finance.commission_rates.edit_button')}
        </Button>
      ),
    },
  ]
}
