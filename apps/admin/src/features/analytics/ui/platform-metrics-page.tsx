import { type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { getCurrentTenantId } from '@/shared/auth/current-role'
import { formatPercent, formatSomoni } from '@/shared/lib/format'
import { DataState } from '@/shared/ui/data-state'
import { PageShell } from '@/shared/ui/page-shell'
import { useFunnelPeriod } from '../api/use-funnel'
import { usePlatformMetrics, type PlatformMetricsData } from '../api/use-platform-metrics'
import { PeriodTabs } from './period-tabs'
import { StatCard } from './stat-card'

// ASSUMPTION: порог вычислен из формулировки kill-критерия («менее 3 из 5-10»), не зафиксирован документом жёстко.
const ACTIVE_PHARMACIES_ALERT_THRESHOLD = 0.6

export const PlatformMetricsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const tenantId = getCurrentTenantId()
  const { mode, period, setMode } = useFunnelPeriod()
  const query = usePlatformMetrics(tenantId, period)

  return (
    <PageShell
      title={t('admin.platform_metrics.title')}
      testId="platform-metrics-page"
      actions={<PeriodTabs mode={mode} onChange={setMode} testId="platform-metrics-period-tabs" />}
    >
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('admin.platform_metrics.loading')}
        errorKey="admin.platform_metrics.error"
        skeleton="cards"
      >
        {query.data !== undefined ? <MetricsGrid data={query.data} t={t} /> : null}
      </DataState>
    </PageShell>
  )
}

interface MetricsGridProps {
  readonly data: PlatformMetricsData
  readonly t: TranslateFunction
}

const MetricsGrid = ({ data, t }: MetricsGridProps): ReactElement => (
  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
    <StatCard
      testId="platform-metrics-card-gmv"
      title={t('admin.platform_metrics.card.gmv.title')}
      value={t('admin.analytics_funnel.amount_somoni', { amount: formatSomoni(data.gmvDiram) })}
    >
      <div className="text-sm text-ink-muted">
        {t('admin.platform_metrics.card.gmv.average_check', { amount: formatSomoni(data.averageCheckDiram) })}
      </div>
    </StatCard>
    <StatCard
      testId="platform-metrics-card-pickup-sla"
      title={t('admin.platform_metrics.card.pickup_sla.title')}
      value={formatPercent(data.pickupSlaComplianceRate)}
    />
    <StatCard
      testId="platform-metrics-card-delivery-sla"
      title={t('admin.platform_metrics.card.delivery_sla.title')}
      value={formatPercent(data.deliverySlaComplianceRate)}
    />
    <StatCard
      testId="platform-metrics-card-cancellation-rate"
      title={t('admin.platform_metrics.card.cancellation_rate.title')}
      value={formatPercent(data.cancellationRate)}
    />
    <ActivePharmaciesCard rate={data.activePharmaciesSendingDataRate} t={t} />
  </div>
)

interface ActivePharmaciesCardProps {
  readonly rate: number
  readonly t: TranslateFunction
}

// Единственная метрика экрана с прямой привязкой к решению «продолжать/останавливать пилот».
const ActivePharmaciesCard = ({ rate, t }: ActivePharmaciesCardProps): ReactElement => (
  <StatCard
    testId="platform-metrics-card-active-pharmacies"
    title={t('admin.platform_metrics.card.active_pharmacies.title')}
    value={formatPercent(rate)}
    tone="accent"
  >
    {rate < ACTIVE_PHARMACIES_ALERT_THRESHOLD ? (
      <div
        data-testid="platform-metrics-active-pharmacies-badge-danger"
        className="mt-1 inline-block self-start rounded-full bg-danger-bg px-2.5 py-1 text-sm text-danger-text"
      >
        {t('admin.platform_metrics.card.active_pharmacies.below_threshold')}
      </div>
    ) : null}
  </StatCard>
)
