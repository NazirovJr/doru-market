/**
 * `SupportTicketQueue` (DTJ-283) — таблица/список карточек тикетов, сортировка по умолчанию:
 * просроченные + высокий приоритет первыми (`model/sla-status.ts#compareByUrgency`, АС1 тикета).
 */
import { useMemo, useState, type ReactElement } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { useSupportTickets } from '../api/use-support-tickets'
import { compareByUrgency, isOverdue } from '../model/sla-status'
import { LINK_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { PageShell } from '@/shared/ui/page-shell'
import { SlaBadge } from './SlaBadge'
import { SupportTicketFilters } from './SupportTicketFilters'

export const SupportTicketQueue = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { query, filters, setFilter } = useSupportTickets()
  const [onlyOverdue, setOnlyOverdue] = useState(false)

  const sortedItems = useMemo(() => {
    const items = query.data ?? []
    const filtered = onlyOverdue ? items.filter((ticket) => isOverdue(ticket)) : items
    return [...filtered].sort((a, b) => compareByUrgency(a, b))
  }, [query.data, onlyOverdue])

  return (
    <PageShell title={t('admin.support.queue.title')} testId="support-ticket-queue">
      <SupportTicketFilters
        filters={filters}
        onFilterChange={setFilter}
        onlyOverdue={onlyOverdue}
        onOnlyOverdueChange={setOnlyOverdue}
      />
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={sortedItems.length === 0}
        loadingLabel={t('admin.support.queue.loading')}
        errorKey="admin.support.queue.error"
        emptyKey="admin.support.queue.empty"
      >
        <ul className="flex flex-col gap-2">
          {sortedItems.map((ticket) => (
            <li
              key={ticket.id}
              data-testid="support-ticket-row"
              data-ticket-id={ticket.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface px-4 py-3"
            >
              <Link className={LINK_CLASS} to={`/admin/support-tickets/${ticket.id}`}>
                {t(`support.category.${ticket.category}`)} — {t(`support.status.${ticket.status}`)}
              </Link>
              <SlaBadge
                firstResponseDueAt={ticket.firstResponseDueAt}
                firstRespondedAt={ticket.firstRespondedAt}
              />
            </li>
          ))}
        </ul>
      </DataState>
    </PageShell>
  )
}
