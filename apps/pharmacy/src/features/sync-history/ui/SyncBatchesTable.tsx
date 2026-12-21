import { useState, type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { Badge, type BadgeTone, DataTable, type DataTableColumn, EmptyState } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import type { InventorySyncBatchListItemDto, InventorySyncBatchStatusDto } from '@dorutj/contracts'
import { BatchErrorsAccordion } from '@/features/sync-history/ui/BatchErrorsAccordion'

export interface SyncBatchesTableProps {
  readonly items: readonly InventorySyncBatchListItemDto[]
}

const STATUS_TONE: Readonly<Record<InventorySyncBatchStatusDto, BadgeTone>> = {
  completed_full_success: 'success',
  completed_partial_success: 'warning',
  failed_validation: 'danger',
  queued: 'neutral',
  processing: 'neutral',
}

function statusLabel(t: TranslateFunction, status: InventorySyncBatchStatusDto): string {
  return t(`pharmacy.inventory.sync_history.status.${status}`)
}

function channelLabel(t: TranslateFunction, channel: InventorySyncBatchListItemDto['channel']): string {
  return t(`pharmacy.inventory.sync_history.channel.${channel}`)
}

function syncTypeLabel(t: TranslateFunction, syncType: InventorySyncBatchListItemDto['syncType']): string {
  return t(`pharmacy.inventory.sync_history.sync_type.${syncType}`)
}

function formatDateTime(iso: string | null, placeholder: string): string {
  return iso === null ? placeholder : new Date(iso).toLocaleString()
}

/** Строка раскрываема, только если в батче реально есть построчные ошибки (SRS-INV-044). */
function hasErrors(item: InventorySyncBatchListItemDto): boolean {
  return item.rejectedRows > 0
}

/**
 * `SyncBatchesTable` (DTJ-169, SRS-INV-043/044) — построчный список батчей. Раскрытие ошибок —
 * `Set<batchId>` локального состояния, каждая строка независима (не одна на весь список).
 */
export const SyncBatchesTable = ({ items }: SyncBatchesTableProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())

  function toggleExpanded(batchId: string): void {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(batchId)) {
        next.delete(batchId)
      } else {
        next.add(batchId)
      }
      return next
    })
  }

  if (items.length === 0) {
    return (
      <div data-testid="sync-batches-table-empty">
        <EmptyState t={t} titleKey="pharmacy.inventory.sync_history.empty" />
      </div>
    )
  }

  const columns: readonly DataTableColumn<InventorySyncBatchListItemDto>[] = [
    {
      key: 'channel',
      header: t('pharmacy.inventory.sync_history.table.channel_column'),
      render: (item) => channelLabel(t, item.channel),
    },
    {
      key: 'type',
      header: t('pharmacy.inventory.sync_history.table.type_column'),
      render: (item) => syncTypeLabel(t, item.syncType),
    },
    {
      key: 'status',
      header: t('pharmacy.inventory.sync_history.table.status_column'),
      render: (item) => (
        <span data-testid={`sync-batch-status-${item.batchId}`} data-tone={STATUS_TONE[item.status]}>
          <Badge tone={STATUS_TONE[item.status]}>{statusLabel(t, item.status)}</Badge>
        </span>
      ),
    },
    {
      key: 'accepted',
      header: t('pharmacy.inventory.sync_history.table.accepted_column'),
      render: (item) => item.acceptedRows,
    },
    {
      key: 'rejected',
      header: t('pharmacy.inventory.sync_history.table.rejected_column'),
      render: (item) => item.rejectedRows,
    },
    {
      key: 'received',
      header: t('pharmacy.inventory.sync_history.table.received_column'),
      render: (item) => formatDateTime(item.receivedAt, '—'),
    },
    {
      key: 'completed',
      header: t('pharmacy.inventory.sync_history.table.completed_column'),
      render: (item) =>
        formatDateTime(item.completedAt, t('pharmacy.inventory.sync_history.table.completed_pending')),
    },
  ]

  return (
    <DataTable
      columns={columns}
      items={items}
      getItemKey={(item) => item.batchId}
      aria-label={t('pharmacy.inventory.sync_history.page_title')}
      data-testid="sync-batches-table"
      minWidthPx={720}
      getRowProps={(item) => ({ 'data-testid': `sync-batch-row-${item.batchId}` })}
      getRowClickHandler={(item) =>
        hasErrors(item)
          ? () => {
              toggleExpanded(item.batchId)
            }
          : undefined
      }
      renderRowDetail={(item) =>
        hasErrors(item) ? (
          <BatchErrorsAccordion
            batch={item}
            isOpen={expanded.has(item.batchId)}
            onToggle={() => {
              toggleExpanded(item.batchId)
            }}
          />
        ) : null
      }
    />
  )
}
