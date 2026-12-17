import type { ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Tabs } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import type { FunnelPeriodMode } from '../api/use-funnel'

const PERIOD_MODES: readonly FunnelPeriodMode[] = ['week', 'month']

export interface PeriodTabsProps {
  readonly mode: FunnelPeriodMode
  readonly onChange: (mode: FunnelPeriodMode) => void
  readonly testId: string
}

/** Переключатель «Неделя / Месяц» всех экранов аналитики; подписи — ключи периода воронки. */
export const PeriodTabs = ({ mode, onChange, testId }: PeriodTabsProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <div data-testid={testId}>
      <Tabs
        aria-label={t('admin.analytics.period_aria_label')}
        activeId={mode}
        tabs={PERIOD_MODES.map((candidate) => ({
          id: candidate,
          label: t(`admin.analytics_funnel.period.${candidate}`),
        }))}
        onChange={(id) => {
          onChange(id as FunnelPeriodMode)
        }}
      />
    </div>
  )
}
