// Фильтр «сеть» — текстовое поле chainId, не Select: эндпоинт списка сетей вне периметра тикета.
import { useEffect, useState, type ChangeEvent, type ReactElement } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import type { PharmacyAccountAdminSummaryDto } from '@dorutj/contracts'
import { Badge, Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { FIELD_CLASS, FILTER_BAR_CLASS, LINK_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { isKnownPharmacyStatus, PHARMACY_STATUS_VALUES, pharmacyStatusTone } from './pharmacy-status'
import {
  usePharmacyAccounts,
  usePharmacyAccountsFilters,
  type PharmacyAccountsFilters,
} from '../api/use-pharmacy-accounts'

export const PharmacyAccountsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { filters, setFilter, resetFilters } = usePharmacyAccountsFilters()
  const [nameDraft, setNameDraft] = useState(filters.name ?? '')
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly PharmacyAccountAdminSummaryDto[]>([])

  const query = usePharmacyAccounts(filters, cursor)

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

  const columns: readonly DataTableColumn<PharmacyAccountAdminSummaryDto>[] = [
    {
      key: 'name',
      header: t('admin.pharmacy_accounts.column.name'),
      render: (account) => (
        <Link className={LINK_CLASS} to={`/admin/onboarding-queue/pharmacy-accounts/${account.id}`}>
          {account.name}
        </Link>
      ),
    },
    {
      key: 'chain',
      header: t('admin.pharmacy_accounts.column.chain'),
      render: (account) => account.chainName ?? '—',
    },
    {
      key: 'status',
      header: t('admin.pharmacy_accounts.column.status'),
      render: (account) => (
        <span data-testid="pharmacy-account-status-badge">
          <Badge tone={pharmacyStatusTone(account.status)}>
            {isKnownPharmacyStatus(account.status)
              ? t(`admin.pharmacy_accounts.status.${account.status}`)
              : account.status}
          </Badge>
        </span>
      ),
    },
    {
      key: 'license',
      header: t('admin.pharmacy_accounts.column.license_expiry'),
      render: (account) => account.licenseExpiryDate ?? '—',
    },
  ]

  return (
    <PageShell title={t('admin.pharmacy_accounts.title')} testId="pharmacy-accounts-page">
      <PharmacyAccountsFiltersForm
        filters={filters}
        nameDraft={nameDraft}
        onNameDraftChange={setNameDraft}
        onSetFilter={setFilter}
        onReset={() => {
          setNameDraft('')
          resetFilters()
        }}
      />
      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.pharmacy_accounts.loading')}
        errorKey="admin.pharmacy_accounts.error"
        emptyKey="admin.pharmacy_accounts.empty"
      >
        <DataTable
          ariaLabel={t('admin.pharmacy_accounts.title')}
          columns={columns}
          rows={items}
          getRowKey={(account) => account.id}
          rowTestId="pharmacy-account-row"
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.pharmacy_accounts.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}

interface PharmacyAccountsFiltersFormProps {
  readonly filters: PharmacyAccountsFilters
  readonly nameDraft: string
  readonly onNameDraftChange: (value: string) => void
  readonly onSetFilter: (key: keyof PharmacyAccountsFilters, value: string | undefined) => void
  readonly onReset: () => void
}

const PharmacyAccountsFiltersForm = ({
  filters,
  nameDraft,
  onNameDraftChange,
  onSetFilter,
  onReset,
}: PharmacyAccountsFiltersFormProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <form
      className={FILTER_BAR_CLASS}
      data-testid="pharmacy-accounts-filters"
      onSubmit={(e) => {
        e.preventDefault()
        onSetFilter('name', nameDraft.trim() === '' ? undefined : nameDraft.trim())
      }}
    >
      <label className={FIELD_CLASS}>
        {t('admin.pharmacy_accounts.filter.status')}
        <select
          value={filters.status ?? ''}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            onSetFilter('status', e.target.value === '' ? undefined : e.target.value)
          }}
        >
          <option value="">{t('admin.pharmacy_accounts.filter.status_all')}</option>
          {PHARMACY_STATUS_VALUES.map((status) => (
            <option key={status} value={status}>
              {t(`admin.pharmacy_accounts.status.${status}`)}
            </option>
          ))}
        </select>
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.pharmacy_accounts.filter.chain_id')}
        <input
          value={filters.chainId ?? ''}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            onSetFilter('chainId', e.target.value.trim() === '' ? undefined : e.target.value.trim())
          }}
        />
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.pharmacy_accounts.filter.name')}
        <input
          value={nameDraft}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            onNameDraftChange(e.target.value)
          }}
        />
      </label>
      <Button type="submit" variant="primary">
        {t('admin.pharmacy_accounts.filter.apply')}
      </Button>
      <Button type="button" variant="secondary" onClick={onReset}>
        {t('admin.pharmacy_accounts.filter.reset')}
      </Button>
    </form>
  )
}
