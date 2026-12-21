import { type ReactElement } from 'react'
import { useT, toIntlLocale, type TranslateFunction } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { ADMIN_LOCALE } from '@/shared/config/locale'
import { getCurrentTenantId } from '@/shared/auth/current-role'
import { formatPercent, formatSomoni } from '@/shared/lib/format'
import { CARD_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { PageShell } from '@/shared/ui/page-shell'
import { useFunnel, useFunnelPeriod, type FunnelData, type FunnelWeeklyTrendPoint } from '../api/use-funnel'
import { PeriodTabs } from './period-tabs'
import { Bar, StatCard } from './stat-card'

function formatWeekLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime())) {
    return isoDate
  }
  return new Intl.DateTimeFormat(toIntlLocale(ADMIN_LOCALE), { day: '2-digit', month: '2-digit' }).format(
    parsed,
  )
}

function safeDivide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator
}

export const FunnelPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const tenantId = getCurrentTenantId()
  const { mode, period, setMode } = useFunnelPeriod()
  const query = useFunnel(tenantId, period)

  return (
    <PageShell
      title={t('admin.analytics_funnel.title')}
      testId="funnel-page"
      actions={<PeriodTabs mode={mode} onChange={setMode} testId="funnel-period-tabs" />}
    >
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('admin.analytics_funnel.loading')}
        errorKey="admin.analytics_funnel.error"
        skeleton="cards"
      >
        {query.data !== undefined ? <FunnelContent data={query.data} t={t} /> : null}
      </DataState>
    </PageShell>
  )
}

interface FunnelContentProps {
  readonly data: FunnelData
  readonly t: TranslateFunction
}

const FunnelContent = ({ data, t }: FunnelContentProps): ReactElement => {
  const realizedPercent = safeDivide(data.totalSavingsRealizedDiram, data.totalSavingsShownDiram)
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <StatCard
          testId="funnel-hero-shown"
          title={t('admin.analytics_funnel.hero.shown_title')}
          value={t('admin.analytics_funnel.amount_somoni', {
            amount: formatSomoni(data.totalSavingsShownDiram),
          })}
        />
        <StatCard
          testId="funnel-hero-realized"
          tone="success"
          title={t('admin.analytics_funnel.hero.realized_title')}
          value={t('admin.analytics_funnel.amount_somoni', {
            amount: formatSomoni(data.totalSavingsRealizedDiram),
          })}
        >
          <div>
            {t('admin.analytics_funnel.hero.realized_percent', { percent: formatPercent(realizedPercent) })}
          </div>
        </StatCard>
      </div>
      <FunnelSteps data={data} t={t} />
      <TrendChart weeklyTrend={data.weeklyTrend} t={t} />
    </>
  )
}

type FunnelStepKey = 'analog_shown' | 'analog_clicked' | 'added_to_cart' | 'order_placed'

interface FunnelStepRow {
  readonly key: FunnelStepKey
  readonly value: number
  readonly conversion: number | null
}

function buildStepRows(data: FunnelData): readonly FunnelStepRow[] {
  return [
    { key: 'analog_shown', value: data.analogShown, conversion: null },
    { key: 'analog_clicked', value: data.analogClicked, conversion: data.conversionRates.shownToClicked },
    { key: 'added_to_cart', value: data.addedToCart, conversion: data.conversionRates.clickedToCart },
    { key: 'order_placed', value: data.orderPlaced, conversion: data.conversionRates.cartToOrder },
  ]
}

const FunnelSteps = ({ data, t }: FunnelContentProps): ReactElement => {
  const rows = buildStepRows(data)
  const maxValue = Math.max(...rows.map((row) => row.value), 1)
  return (
    <div data-testid="funnel-steps" className={`${CARD_CLASS} flex flex-col gap-4`}>
      <h2 className="text-lg font-semibold">{t('admin.analytics_funnel.funnel.title')}</h2>
      {rows.map((row) => (
        <div key={row.key} data-testid="funnel-step-row" className="flex flex-col gap-1">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>{t(`admin.analytics_funnel.step.${row.key}`)}</span>
            <span className="text-ink-muted">
              {row.value}
              {row.conversion !== null
                ? ` · ${t('admin.analytics_funnel.conversion_from_previous', { percent: formatPercent(row.conversion) })}`
                : ''}
            </span>
          </div>
          <Bar percent={(row.value / maxValue) * 100} />
        </div>
      ))}
    </div>
  )
}

interface TrendChartProps {
  readonly weeklyTrend: readonly FunnelWeeklyTrendPoint[]
  readonly t: TranslateFunction
}

const TrendChart = ({ weeklyTrend, t }: TrendChartProps): ReactElement => {
  const maxValue = Math.max(...weeklyTrend.map((point) => point.realizedSavingsDiram), 1)
  return (
    <div data-testid="funnel-trend" className={`${CARD_CLASS} flex flex-col gap-4`}>
      <h2 className="text-lg font-semibold">{t('admin.analytics_funnel.trend.title')}</h2>
      <div className="flex h-36 items-end gap-3">
        {weeklyTrend.map((point) => (
          <div
            key={point.weekLabel}
            data-testid="funnel-trend-bar"
            className="flex h-full flex-1 flex-col items-center justify-end gap-2"
          >
            <div
              className="w-full max-w-9 rounded-t-sm bg-accent"
              style={{ height: `${String((point.realizedSavingsDiram / maxValue) * 100)}%` }}
            />
            <span className="text-xs text-ink-muted">{formatWeekLabel(point.weekLabel)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
