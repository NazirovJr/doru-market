// Обзор своих точек. Без фильтра по сети (chainId резолвится сервером через scope=own).
import { useEffect, useState, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Badge } from '@dorutj/ui'
import type { PharmacyAccountAdminSummaryDto } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { useInventorySummary, useOwnPharmacyAccounts } from '../api/use-pharmacy-accounts'
import { pharmacyStatusTone } from './pharmacy-status'

const LICENSE_EXPIRY_WARNING_DAYS = 30
const HOURS_PER_DAY = 24
const MINUTES_PER_HOUR = 60
const SECONDS_PER_MINUTE = 60
const MS_PER_SECOND = 1000
const MS_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR * SECONDS_PER_MINUTE * MS_PER_SECOND

function isLicenseExpiringSoon(licenseExpiryDate: string | null): boolean {
  if (licenseExpiryDate === null) return false
  const daysLeft = (new Date(licenseExpiryDate).getTime() - Date.now()) / MS_PER_DAY
  return daysLeft < LICENSE_EXPIRY_WARNING_DAYS
}

export const OwnPharmaciesPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly PharmacyAccountAdminSummaryDto[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const query = useOwnPharmacyAccounts(cursor)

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
      header: t('admin.own_pharmacies.column.name'),
      render: (account) => (
        <button
          type="button"
          data-testid="own-pharmacy-name-toggle"
          onClick={(event) => {
            event.stopPropagation()
            setExpandedId((prev) => (prev === account.id ? null : account.id))
          }}
        >
          {account.name}
        </button>
      ),
    },
    {
      key: 'status',
      header: t('admin.own_pharmacies.column.status'),
      render: (account) => (
        <span data-testid="own-pharmacy-status-badge">
          <Badge tone={pharmacyStatusTone(account.status)}>
            {t(`admin.pharmacy_accounts.status.${account.status}`)}
          </Badge>
        </span>
      ),
    },
    {
      key: 'license',
      header: t('admin.own_pharmacies.column.license_expiry'),
      render: (account) => (
        <span className="flex flex-wrap items-center gap-2">
          {account.licenseExpiryDate ?? '—'}
          {isLicenseExpiringSoon(account.licenseExpiryDate) ? (
            <span data-testid="own-pharmacy-license-warning-badge">
              <Badge tone="warning">{t('admin.own_pharmacies.license_expiring_soon')}</Badge>
            </span>
          ) : null}
        </span>
      ),
    },
  ]

  return (
    <PageShell title={t('admin.own_pharmacies.title')} testId="own-pharmacies-page">
      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.own_pharmacies.loading')}
        errorKey="admin.own_pharmacies.error"
        emptyKey="admin.own_pharmacies.empty"
      >
        <DataTable
          ariaLabel={t('admin.own_pharmacies.title')}
          columns={columns}
          rows={items}
          getRowKey={(account) => account.id}
          rowTestId="own-pharmacy-row"
          expandedTestId="own-pharmacy-inventory-summary-row"
          renderExpanded={(account) =>
            expandedId === account.id ? <InventorySummary pharmacyId={account.id} /> : null
          }
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.own_pharmacies.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}

const InventorySummary = ({ pharmacyId }: { readonly pharmacyId: string }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const query = useInventorySummary(pharmacyId)

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {query.isLoading ? (
        <span role="status">{t('admin.own_pharmacies.inventory_summary.loading')}</span>
      ) : null}
      {query.error !== null ? (
        <span role="alert">{t('admin.own_pharmacies.inventory_summary.error')}</span>
      ) : null}
      {query.data !== undefined ? (
        <span data-testid="own-pharmacy-inventory-summary" className="flex flex-wrap items-center gap-2">
          {t('admin.own_pharmacies.inventory_summary.sku_count', { count: query.data.skuCount })}
          {' · '}
          {t('admin.own_pharmacies.inventory_summary.stale_share', {
            percent: query.data.staleDataSharePercent,
          })}
          {query.data.staleDataSharePercent > 0 ? (
            <span data-testid="own-pharmacy-inventory-stale-warning-badge">
              <Badge tone="warning">{t('admin.own_pharmacies.inventory_summary.stale_warning')}</Badge>
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  )
}
