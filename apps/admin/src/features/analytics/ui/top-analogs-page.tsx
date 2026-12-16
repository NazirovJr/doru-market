// Дефолт-сортировка timesShown:desc — контракт бэкенда (ORDER BY COUNT(*) DESC), фронт не пересортировывает.
import { type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { Badge, type BadgeTone } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { getCurrentTenantId } from '@/shared/auth/current-role'
import { formatPercent, formatSomoni } from '@/shared/lib/format'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { PageShell } from '@/shared/ui/page-shell'
import { ReportExportButton } from '@/shared/ui/report-export-button'
import { useFunnelPeriod, type FunnelPeriodMode } from '../api/use-funnel'
import { useTopAnalogs, type TopAnalogsData } from '../api/use-top-analogs'
import { PeriodTabs } from './period-tabs'

const DAYS_PER_MONTH_APPROX = 30
const DAYS_PER_WEEK = 7
const CONVERSION_HIGH_THRESHOLD = 0.15
const CONVERSION_LOW_THRESHOLD = 0.05

// week/month ≤31 дня — экспорт всегда синхронный.
function periodModeToDays(mode: FunnelPeriodMode): number {
  return mode === 'week' ? DAYS_PER_WEEK : DAYS_PER_MONTH_APPROX
}

function conversionTone(rate: number): BadgeTone {
  if (rate >= CONVERSION_HIGH_THRESHOLD) return 'success'
  return rate >= CONVERSION_LOW_THRESHOLD ? 'warning' : 'danger'
}

export const TopAnalogsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const tenantId = getCurrentTenantId()
  const { mode, period, setMode } = useFunnelPeriod()
  const query = useTopAnalogs(tenantId, period)

  return (
    <PageShell
      title={t('admin.top_analogs.title')}
      testId="top-analogs-page"
      actions={
        <>
          <PeriodTabs mode={mode} onChange={setMode} testId="top-analogs-period-tabs" />
          <ReportExportButton
            reportType="top-analogs"
            periodDays={periodModeToDays(mode)}
            params={{ tenantId: tenantId ?? '', period }}
            rows={(query.data ?? []) as unknown as readonly Record<string, unknown>[]}
            columns={[
              { key: 'medicineName', header: t('admin.top_analogs.column.medicine') },
              { key: 'avgSavingsDiram', header: t('admin.top_analogs.column.avg_savings') },
              { key: 'timesShown', header: t('admin.top_analogs.column.times_shown') },
              { key: 'conversionToOrder', header: t('admin.top_analogs.column.conversion') },
            ]}
            fileBaseName="top-analogs"
          />
        </>
      }
    >
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={query.data?.length === 0}
        loadingLabel={t('admin.top_analogs.loading')}
        errorKey="admin.top_analogs.error"
        emptyKey="admin.top_analogs.empty"
      >
        {query.data !== undefined ? <TopAnalogsTable data={query.data} t={t} /> : null}
      </DataState>
    </PageShell>
  )
}

interface TopAnalogsTableProps {
  readonly data: TopAnalogsData
  readonly t: TranslateFunction
}

const TopAnalogsTable = ({ data, t }: TopAnalogsTableProps): ReactElement => {
  const columns: readonly DataTableColumn<TopAnalogsData[number]>[] = [
    { key: 'medicine', header: t('admin.top_analogs.column.medicine'), render: (item) => item.medicineName },
    {
      key: 'avgSavings',
      header: t('admin.top_analogs.column.avg_savings'),
      align: 'end',
      render: (item) =>
        t('admin.analytics_funnel.amount_somoni', { amount: formatSomoni(item.avgSavingsDiram) }),
    },
    {
      key: 'timesShown',
      header: t('admin.top_analogs.column.times_shown'),
      align: 'end',
      render: (item) => item.timesShown,
    },
    {
      key: 'conversion',
      header: t('admin.top_analogs.column.conversion'),
      align: 'end',
      render: (item) => (
        <span data-testid="top-analogs-conversion-badge">
          <Badge tone={conversionTone(item.conversionToOrder)}>{formatPercent(item.conversionToOrder)}</Badge>
        </span>
      ),
    },
  ]
  return (
    <div data-testid="top-analogs-table">
      <DataTable
        ariaLabel={t('admin.top_analogs.title')}
        columns={columns}
        rows={data}
        getRowKey={(item) => item.medicineId}
        rowTestId="top-analogs-row"
      />
    </div>
  )
}
