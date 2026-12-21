/**
 * `SlaBadge` (DTJ-283) — индикатор SLA первого ответа: `ok` (успех), `warning` (< 15 минут до
 * дедлайна), `overdue` (просрочено, эскалация `priority > 0` от `SupportSlaMonitorJob`, DTJ-280),
 * `responded` (нейтрально). Цвет задаёт `Badge` из `@dorutj/ui` (токены `--brand-*`), состояние
 * считает `model/sla-status.ts` (чистая функция).
 */
import type { ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import type { BadgeTone } from '@dorutj/ui'
import { Badge } from '@dorutj/ui'
import { computeSlaState, type SlaState, type SlaTicketLike } from '../model/sla-status'

const STATE_TONE: Readonly<Record<SlaState, BadgeTone>> = {
  ok: 'success',
  warning: 'warning',
  overdue: 'danger',
  responded: 'neutral',
}

export type SlaBadgeProps = SlaTicketLike

export const SlaBadge = ({ firstResponseDueAt, firstRespondedAt }: SlaBadgeProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const state = computeSlaState({ firstResponseDueAt, firstRespondedAt })
  return (
    <span data-testid="sla-badge" data-sla-state={state}>
      <Badge tone={STATE_TONE[state]}>{t(`admin.support.sla.${state}`)}</Badge>
    </span>
  )
}
