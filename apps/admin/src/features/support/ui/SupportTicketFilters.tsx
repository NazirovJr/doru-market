/**
 * `SupportTicketFilters` (DTJ-283) — панель фильтров очереди: статус/категория (server-side,
 * `use-support-tickets.ts`, синхронизированы с URL) + «только просроченные» (client-side,
 * `model/sla-status.ts`, см. её JSDoc). Ноль бизнес-логики — чистый рендер контролов.
 */
import type { ChangeEvent, ReactElement } from 'react'
import { SUPPORT_TICKET_CATEGORY_VALUES, SUPPORT_TICKET_STATUS_VALUES } from '@dorutj/contracts'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import type { SupportTicketsFilters } from '../api/use-support-tickets'

export interface SupportTicketFiltersProps {
  readonly filters: SupportTicketsFilters
  readonly onFilterChange: (key: keyof SupportTicketsFilters, value: string | undefined) => void
  readonly onlyOverdue: boolean
  readonly onOnlyOverdueChange: (value: boolean) => void
}

function toOptionalValue(event: ChangeEvent<HTMLSelectElement>): string | undefined {
  return event.target.value.length === 0 ? undefined : event.target.value
}

export const SupportTicketFilters = ({
  filters,
  onFilterChange,
  onlyOverdue,
  onOnlyOverdueChange,
}: SupportTicketFiltersProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <div className={FILTER_BAR_CLASS} data-testid="support-ticket-filters">
      <label className={FIELD_CLASS}>
        {t('admin.support.filters.status')}
        <select
          value={filters.status ?? ''}
          onChange={(event) => {
            onFilterChange('status', toOptionalValue(event))
          }}
        >
          <option value="">{t('admin.support.filters.all')}</option>
          {SUPPORT_TICKET_STATUS_VALUES.map((status) => (
            <option key={status} value={status}>
              {t(`support.status.${status}`)}
            </option>
          ))}
        </select>
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.support.filters.category')}
        <select
          value={filters.category ?? ''}
          onChange={(event) => {
            onFilterChange('category', toOptionalValue(event))
          }}
        >
          <option value="">{t('admin.support.filters.all')}</option>
          {SUPPORT_TICKET_CATEGORY_VALUES.map((category) => (
            <option key={category} value={category}>
              {t(`support.category.${category}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={onlyOverdue}
          onChange={(event) => {
            onOnlyOverdueChange(event.target.checked)
          }}
        />
        {t('admin.support.filters.only_overdue')}
      </label>
    </div>
  )
}
