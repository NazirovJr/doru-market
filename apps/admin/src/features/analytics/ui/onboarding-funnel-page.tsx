import { type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { getCurrentTenantId } from '@/shared/auth/current-role'
import { DataState } from '@/shared/ui/data-state'
import { PageShell } from '@/shared/ui/page-shell'
import { ReportExportButton } from '@/shared/ui/report-export-button'
import { useFunnelPeriod, type FunnelPeriodMode } from '../api/use-funnel'
import { useOnboardingFunnel, type OnboardingFunnelData } from '../api/use-onboarding-funnel'
import { PeriodTabs } from './period-tabs'
import { Bar, StatCard } from './stat-card'

const HOURS_FRACTION_DIGITS = 1
const DECISION_ORDER = ['approved', 'rejected'] as const
const DAYS_PER_MONTH_APPROX = 30
const DAYS_PER_WEEK = 7

// week/month ≤31 дня — экспорт всегда синхронный.
function periodModeToDays(mode: FunnelPeriodMode): number {
  return mode === 'week' ? DAYS_PER_WEEK : DAYS_PER_MONTH_APPROX
}

export const OnboardingFunnelPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const tenantId = getCurrentTenantId()
  const { mode, period, setMode } = useFunnelPeriod()
  const query = useOnboardingFunnel(tenantId, period)

  return (
    <PageShell
      title={t('admin.onboarding_funnel.title')}
      testId="onboarding-funnel-page"
      actions={
        <>
          <PeriodTabs mode={mode} onChange={setMode} testId="onboarding-funnel-period-tabs" />
          <ReportExportButton
            reportType="onboarding-funnel"
            periodDays={periodModeToDays(mode)}
            params={{ tenantId: tenantId ?? '', period }}
            rows={(query.data ?? []) as unknown as readonly Record<string, unknown>[]}
            columns={[
              { key: 'decision', header: t('admin.onboarding_funnel.column.decision') },
              {
                key: 'averageDurationHours',
                header: t('admin.onboarding_funnel.column.average_duration_hours'),
              },
              { key: 'count', header: t('admin.onboarding_funnel.column.count') },
            ]}
            fileBaseName="onboarding-funnel"
          />
        </>
      }
    >
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={query.data?.length === 0}
        loadingLabel={t('admin.onboarding_funnel.loading')}
        errorKey="admin.onboarding_funnel.error"
        emptyKey="admin.onboarding_funnel.empty"
        skeleton="cards"
      >
        {query.data !== undefined ? <OnboardingFunnelChart data={query.data} t={t} /> : null}
      </DataState>
    </PageShell>
  )
}

interface OnboardingFunnelChartProps {
  readonly data: OnboardingFunnelData
  readonly t: TranslateFunction
}

const OnboardingFunnelChart = ({ data, t }: OnboardingFunnelChartProps): ReactElement => {
  const byDecision = new Map(data.map((item) => [item.decision, item]))
  const maxHours = Math.max(...data.map((item) => item.averageDurationHours), 1)
  return (
    <div data-testid="onboarding-funnel-chart" className="grid gap-5 sm:grid-cols-2">
      {DECISION_ORDER.map((decision) => {
        const item = byDecision.get(decision)
        return (
          <StatCard
            key={decision}
            testId={`onboarding-funnel-bar-${decision}`}
            title={t(`admin.onboarding_funnel.decision.${decision}`)}
            value={
              item === undefined
                ? '—'
                : t('admin.onboarding_funnel.hours', {
                    hours: item.averageDurationHours.toFixed(HOURS_FRACTION_DIGITS),
                  })
            }
          >
            <div className="text-sm text-ink-muted">
              {t('admin.onboarding_funnel.count', { count: item?.count ?? 0 })}
            </div>
            <div className="mt-2">
              <Bar percent={((item?.averageDurationHours ?? 0) / maxHours) * 100} />
            </div>
          </StatCard>
        )
      })}
    </div>
  )
}
