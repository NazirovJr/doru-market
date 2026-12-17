// metadata не маскируется
// повторно — уже замаскирована на уровне записи, страница только показывает JSON как есть.
import { useEffect, useState, type ChangeEvent, type ReactElement, type SyntheticEvent } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { AUDIT_LOG_CATEGORY_VALUES, type AuditLogCategory, type AuditLogEntryDto } from '@dorutj/contracts'
import { Badge, Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDateTime } from '@/shared/lib/format'
import { FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { useAuditLog, useAuditLogFilters } from '../api/use-audit-log'

interface DraftFilters {
  readonly category: AuditLogCategory | ''
  readonly entityId: string
  readonly createdAtFrom: string
  readonly createdAtTo: string
}

const EMPTY_DRAFT: DraftFilters = { category: '', entityId: '', createdAtFrom: '', createdAtTo: '' }

export const AuditLogPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { filters, setFilter, resetFilters } = useAuditLogFilters()
  const [draft, setDraft] = useState<DraftFilters>(EMPTY_DRAFT)
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly AuditLogEntryDto[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const query = useAuditLog(filters, cursor)

  // смена фильтров сбрасывает накопленные страницы
  useEffect(() => {
    setCursor(null)
    setItems([])
  }, [filters])

  useEffect(() => {
    if (query.data === undefined) return
    setItems((prev) => (cursor === null ? query.data.items : [...prev, ...query.data.items]))
  }, [query.data])

  function applyFilters(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    setFilter('category', draft.category === '' ? undefined : draft.category)
    setFilter('entityId', draft.entityId.trim() === '' ? undefined : draft.entityId.trim())
    setFilter('createdAtFrom', draft.createdAtFrom === '' ? undefined : draft.createdAtFrom)
    setFilter('createdAtTo', draft.createdAtTo === '' ? undefined : draft.createdAtTo)
  }

  function handleReset(): void {
    setDraft(EMPTY_DRAFT)
    resetFilters()
  }

  function loadMore(): void {
    if (query.data?.nextCursor != null) {
      setCursor(query.data.nextCursor)
    }
  }

  const columns: readonly DataTableColumn<AuditLogEntryDto>[] = [
    {
      key: 'createdAt',
      header: t('admin.audit_log.column.created_at'),
      render: (entry) => formatIsoDateTime(entry.createdAt),
    },
    {
      key: 'category',
      header: t('admin.audit_log.column.category'),
      render: (entry) => (
        <span data-testid="audit-log-category-badge">
          <Badge tone="neutral">{t(`admin.audit_log.category.${entry.category}`)}</Badge>
        </span>
      ),
    },
    {
      key: 'entity',
      header: t('admin.audit_log.column.entity'),
      render: (entry) => `${entry.entityType}:${entry.entityId}`,
    },
    {
      key: 'actor',
      header: t('admin.audit_log.column.actor'),
      render: (entry) => entry.actorUserId ?? t('admin.audit_log.system_actor'),
    },
    { key: 'action', header: t('admin.audit_log.column.action'), render: (entry) => entry.action },
    { key: 'reason', header: t('admin.audit_log.column.reason'), render: (entry) => entry.reason ?? '—' },
  ]

  return (
    <PageShell title={t('admin.audit_log.title')} testId="audit-log-page">
      <AuditLogFiltersForm
        draft={draft}
        onChange={setDraft}
        onSubmit={applyFilters}
        onReset={handleReset}
        t={t}
      />
      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.audit_log.loading')}
        errorKey="admin.audit_log.error"
        emptyKey="admin.audit_log.empty"
      >
        <DataTable
          ariaLabel={t('admin.audit_log.title')}
          columns={columns}
          rows={items}
          getRowKey={(entry) => entry.id}
          rowTestId="audit-log-row"
          expandedTestId="audit-log-metadata-row"
          onRowClick={(entry) => {
            setExpandedId((current) => (current === entry.id ? null : entry.id))
          }}
          renderExpanded={(entry) =>
            expandedId === entry.id ? (
              <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs">
                {JSON.stringify(entry.metadata, null, 2)}
              </pre>
            ) : null
          }
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.audit_log.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}

interface AuditLogFiltersFormProps {
  readonly draft: DraftFilters
  readonly onChange: (draft: DraftFilters) => void
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void
  readonly onReset: () => void
  readonly t: TranslateFunction
}

const AuditLogFiltersForm = ({
  draft,
  onChange,
  onSubmit,
  onReset,
  t,
}: AuditLogFiltersFormProps): ReactElement => {
  return (
    <form className={FILTER_BAR_CLASS} onSubmit={onSubmit} data-testid="audit-log-filters">
      <label className={FIELD_CLASS}>
        {t('admin.audit_log.filter.category')}
        <select
          value={draft.category}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            onChange({ ...draft, category: e.target.value as AuditLogCategory | '' })
          }}
        >
          <option value="">{t('admin.audit_log.filter.category_all')}</option>
          {AUDIT_LOG_CATEGORY_VALUES.map((value) => (
            <option key={value} value={value}>
              {t(`admin.audit_log.category.${value}`)}
            </option>
          ))}
        </select>
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.audit_log.filter.entity_id')}
        <input
          value={draft.entityId}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            onChange({ ...draft, entityId: e.target.value })
          }}
        />
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.audit_log.filter.created_at_from')}
        <input
          type="date"
          value={draft.createdAtFrom}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            onChange({ ...draft, createdAtFrom: e.target.value })
          }}
        />
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.audit_log.filter.created_at_to')}
        <input
          type="date"
          value={draft.createdAtTo}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            onChange({ ...draft, createdAtTo: e.target.value })
          }}
        />
      </label>
      <Button type="submit" variant="primary">
        {t('admin.audit_log.filter.apply')}
      </Button>
      <Button type="button" variant="secondary" onClick={onReset}>
        {t('admin.audit_log.filter.reset')}
      </Button>
    </form>
  )
}
