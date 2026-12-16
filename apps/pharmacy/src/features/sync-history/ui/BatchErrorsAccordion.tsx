import { useState, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Button, EmptyState, ErrorState, Skeleton } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import type { InventorySyncBatchListItemDto, InventorySyncRowErrorResponseDto } from '@dorutj/contracts'
import { downloadSyncErrorReport, useBatchRowErrors } from '@/features/sync-history/api/use-sync-batches'

export interface BatchErrorsAccordionProps {
  readonly batch: InventorySyncBatchListItemDto
  readonly isOpen: boolean
  readonly onToggle: () => void
}

interface ErrorsListProps {
  readonly isPending: boolean
  readonly isError: boolean
  readonly rows: readonly InventorySyncRowErrorResponseDto[] | undefined
  readonly onRetry: () => void
}

const ErrorsList = ({ isPending, isError, rows, onRetry }: ErrorsListProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  if (isPending) {
    return (
      <div
        role="status"
        aria-label={t('pharmacy.inventory.sync_history.errors.loading')}
        className="flex flex-col gap-2"
      >
        <Skeleton variant="text" />
        <Skeleton variant="text" width="70%" />
      </div>
    )
  }
  if (isError) {
    return (
      <ErrorState
        t={t}
        titleKey="pharmacy.inventory.sync_history.errors.error"
        variant="inline"
        onRetry={onRetry}
      />
    )
  }
  if (rows === undefined || rows.length === 0) {
    return <EmptyState t={t} titleKey="pharmacy.inventory.sync_history.errors.empty" />
  }
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((rowError) => (
        <li key={rowError.rowIndex} className="text-sm text-ink" data-testid="batch-error-row">
          <span className="font-medium">
            {t('pharmacy.inventory.sync_history.errors.row_label', { rowIndex: rowError.rowIndex })}:
          </span>{' '}
          {rowError.message}
        </li>
      ))}
    </ul>
  )
}

interface DownloadReportButtonProps {
  readonly batchId: string
  readonly sourceUploadId: string
}

const DownloadReportButton = ({ batchId, sourceUploadId }: DownloadReportButtonProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [downloadError, setDownloadError] = useState(false)

  function handleDownload(): void {
    setDownloadError(false)
    downloadSyncErrorReport(sourceUploadId).catch(() => {
      setDownloadError(true)
    })
  }

  return (
    <div>
      <Button
        type="button"
        variant="ghost"
        onClick={handleDownload}
        data-testid={`batch-download-error-report-${batchId}`}
      >
        {t('pharmacy.inventory.sync_history.errors.download_report')}
      </Button>
      {downloadError ? (
        <p role="alert" className="text-xs text-brand-danger">
          {t('pharmacy.inventory.sync_history.errors.download_report_error')}
        </p>
      ) : null}
    </div>
  )
}

// useBatchRowErrors грузит /errors только при isOpen=true — не N+1 запросов на список.
export const BatchErrorsAccordion = ({
  batch,
  isOpen,
  onToggle,
}: BatchErrorsAccordionProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const errorsQuery = useBatchRowErrors(batch.batchId, isOpen)
  const canDownloadReport = batch.sourceUploadId !== null && batch.rejectedRows > 0

  return (
    <div className="flex flex-col gap-2" data-testid={`batch-errors-accordion-${batch.batchId}`}>
      <Button
        type="button"
        variant="ghost"
        onClick={onToggle}
        data-testid={`batch-errors-toggle-${batch.batchId}`}
      >
        {t(
          isOpen
            ? 'pharmacy.inventory.sync_history.errors.toggle_collapse'
            : 'pharmacy.inventory.sync_history.errors.toggle_expand',
        )}
      </Button>

      {isOpen ? (
        <div
          className="flex flex-col gap-2 rounded-md border border-line p-3"
          data-testid={`batch-errors-panel-${batch.batchId}`}
        >
          <ErrorsList
            isPending={errorsQuery.isPending}
            isError={errorsQuery.isError}
            rows={errorsQuery.data}
            onRetry={() => {
              void errorsQuery.refetch()
            }}
          />
          {canDownloadReport && batch.sourceUploadId !== null ? (
            <DownloadReportButton batchId={batch.batchId} sourceUploadId={batch.sourceUploadId} />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
