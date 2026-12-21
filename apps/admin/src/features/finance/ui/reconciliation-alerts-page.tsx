// SRS-ADM-034 — единственный экран платформы, помеченный «требует немедленного расследования» в самом UI.
import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import { Badge } from '@dorutj/ui'
import type { FinanceReconciliationAlertDto } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDateTime, formatSomoni } from '@/shared/lib/format'
import { ALERT_BANNER_CLASS, LINK_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { useReconciliationAlerts } from '../api/use-finance-ledger'

export const ReconciliationAlertsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly FinanceReconciliationAlertDto[]>([])
  const query = useReconciliationAlerts(cursor)

  useEffect(() => {
    if (query.data === undefined) return
    setItems((prev) => (cursor === null ? query.data.items : [...prev, ...query.data.items]))
  }, [query.data])

  function loadMore(): void {
    if (query.data?.nextCursor != null) {
      setCursor(query.data.nextCursor)
    }
  }

  const columns: readonly DataTableColumn<FinanceReconciliationAlertDto>[] = [
    {
      key: 'order',
      header: t('admin.finance.reconciliation_alerts.column.order'),
      render: (alert) => (
        <Link className={LINK_CLASS} to={`/admin/orders/${alert.orderId}`}>
          {alert.orderId}
        </Link>
      ),
    },
    {
      key: 'discrepancy',
      header: t('admin.finance.reconciliation_alerts.column.discrepancy'),
      align: 'end',
      render: (alert) => formatSomoni(alert.discrepancyDiram),
    },
    {
      key: 'repeat',
      header: t('admin.finance.reconciliation_alerts.column.repeat_count'),
      align: 'end',
      render: (alert) => alert.repeatDetectionCount,
    },
    {
      key: 'detectedAt',
      header: t('admin.finance.reconciliation_alerts.column.detected_at'),
      render: (alert) => formatIsoDateTime(alert.detectedAt),
    },
    {
      key: 'status',
      header: t('admin.finance.reconciliation_alerts.column.status'),
      render: () => (
        <span data-testid="reconciliation-alert-badge">
          <Badge tone="danger">{t('admin.finance.reconciliation_alerts.badge_danger')}</Badge>
        </span>
      ),
    },
  ]

  return (
    <PageShell title={t('admin.finance.reconciliation_alerts.title')} testId="reconciliation-alerts-page">
      <p role="alert" data-testid="reconciliation-alert-warning" className={ALERT_BANNER_CLASS}>
        {t('admin.finance.reconciliation_alert_warning')}
      </p>
      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.finance.loading')}
        errorKey="admin.finance.error"
        emptyKey="admin.finance.reconciliation_alerts.empty"
      >
        <DataTable
          ariaLabel={t('admin.finance.reconciliation_alerts.title')}
          columns={columns}
          rows={items}
          getRowKey={(alert) => alert.orderId}
          rowTestId="reconciliation-alert-row"
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.finance.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}
