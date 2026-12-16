import { type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Button, type DataTableColumn, EmptyState, ErrorState, Skeleton } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import {
  isRowExpiryValid,
  isRowPriceValid,
  isRowQuantityValid,
  type BulkGridRow,
} from '@/features/inventory-bulk/api/use-bulk-grid'

const RANDOM_ID_RADIX = 36

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 'YYYY-MM-DD'.length)
}

export function makeRowId(): string {
  return `bulk-row-${Math.random().toString(RANDOM_ID_RADIX).slice(2)}-${String(Date.now())}`
}

type EditableField = 'priceTjs' | 'quantity' | 'expiryDate' | 'batchNumber'

interface FieldConfig {
  readonly field: EditableField
  readonly type: 'number' | 'date' | 'text'
  readonly step?: string
  readonly testId: string
  readonly labelKey: string
  readonly widthClass: string
  readonly isInvalid: (row: BulkGridRow, today: string) => boolean
}

const NEVER_INVALID = (): boolean => false

const FIELD_CONFIGS: readonly FieldConfig[] = [
  {
    field: 'priceTjs',
    type: 'number',
    step: '0.01',
    testId: 'bulk-grid-price-input',
    labelKey: 'pharmacy.inventory.bulk_edit.grid_price_column',
    widthClass: 'w-24',
    isInvalid: (row) => row.priceTjs.length > 0 && !isRowPriceValid(row.priceTjs),
  },
  {
    field: 'quantity',
    type: 'number',
    step: '1',
    testId: 'bulk-grid-quantity-input',
    labelKey: 'pharmacy.inventory.bulk_edit.grid_quantity_column',
    widthClass: 'w-20',
    isInvalid: (row) => row.quantity.length > 0 && !isRowQuantityValid(row.quantity),
  },
  {
    field: 'expiryDate',
    type: 'date',
    testId: 'bulk-grid-expiry-input',
    labelKey: 'pharmacy.inventory.bulk_edit.grid_expiry_column',
    widthClass: '',
    isInvalid: (row, today) => row.expiryDate.length > 0 && !isRowExpiryValid(row.expiryDate, today),
  },
  {
    field: 'batchNumber',
    type: 'text',
    testId: 'bulk-grid-batch-input',
    labelKey: 'pharmacy.inventory.bulk_edit.grid_batch_column',
    widthClass: 'w-24',
    isInvalid: NEVER_INVALID,
  },
]

export interface GridContext {
  readonly today: string
  readonly readOnly: boolean
  readonly onChange: (rowId: string, patch: Partial<BulkGridRow>) => void
  readonly onRemove: (rowId: string) => void
}

// Ячейки — сырые <input>: Input (packages/ui) обязан показать видимый label, задвоив подпись колонки.
const FieldCell = ({
  row,
  config,
  context,
}: {
  readonly row: BulkGridRow
  readonly config: FieldConfig
  readonly context: GridContext
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <input
      type={config.type}
      step={config.step}
      value={row[config.field]}
      data-testid={config.testId}
      aria-invalid={config.isInvalid(row, context.today)}
      aria-label={t(config.labelKey)}
      disabled={context.readOnly}
      className={`${config.widthClass} rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink disabled:opacity-50`}
      onChange={(event) => {
        context.onChange(row.rowId, { [config.field]: event.target.value })
      }}
    />
  )
}

const RemoveCell = ({
  row,
  context,
}: {
  readonly row: BulkGridRow
  readonly context: GridContext
}): ReactElement | null => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  if (context.readOnly) {
    return null
  }
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => {
        context.onRemove(row.rowId)
      }}
      data-testid="bulk-grid-remove-row"
    >
      {t('pharmacy.inventory.bulk_edit.grid_remove_row')}
    </Button>
  )
}

export function buildGridColumns(
  t: (key: string) => string,
  context: GridContext,
): readonly DataTableColumn<BulkGridRow>[] {
  return [
    {
      key: 'medicine',
      header: t('pharmacy.inventory.bulk_edit.grid_medicine_column'),
      render: (row) => row.medicineLabel,
    },
    ...FIELD_CONFIGS.map((config) => ({
      key: config.field,
      header: t(config.labelKey),
      render: (row: BulkGridRow) => <FieldCell row={row} config={config} context={context} />,
    })),
    { key: 'actions', header: '', render: (row) => <RemoveCell row={row} context={context} /> },
  ]
}

// Пустая сетка: загрузка, ошибка с повтором или «строк пока нет» — по одному состоянию на экран.
export const GridPlaceholder = ({
  isPending,
  isError,
  onRetry,
}: {
  readonly isPending: boolean
  readonly isError: boolean
  readonly onRetry: () => void
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  if (isPending) {
    return (
      <div
        role="status"
        aria-label={t('pharmacy.inventory.bulk_edit.grid_title')}
        className="flex flex-col gap-2"
        data-testid="bulk-grid-loading"
      >
        <Skeleton variant="row" />
        <Skeleton variant="row" />
      </div>
    )
  }
  if (isError) {
    return (
      <div data-testid="bulk-grid-error">
        <ErrorState
          t={t}
          titleKey="pharmacy.inventory.bulk_edit.grid_load_error"
          variant="inline"
          onRetry={onRetry}
        />
      </div>
    )
  }
  return (
    <div data-testid="bulk-grid-empty">
      <EmptyState t={t} titleKey="pharmacy.inventory.bulk_edit.grid_empty" />
    </div>
  )
}

// Вынесено из BulkEditGrid — снижает цикломатическую сложность основного компонента (C1, порог 10).
export const AddRowControl = ({
  canEdit,
  onClick,
}: {
  readonly canEdit: boolean
  readonly onClick: () => void
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  if (!canEdit) {
    return (
      <p role="status" data-testid="bulk-grid-readonly-hint" className="text-sm text-ink-muted">
        {t('pharmacy.inventory.point_edit.error_insufficient_role')}
      </p>
    )
  }
  return (
    <Button type="button" variant="secondary" onClick={onClick} data-testid="bulk-grid-add-row-button">
      {t('pharmacy.inventory.bulk_edit.grid_add_row')}
    </Button>
  )
}
