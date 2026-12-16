import { useEffect, useState, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Button, DataTable } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import { canSaveInventory } from '@/shared/auth/inventory-permissions'
import {
  BULK_GRID_PAGE_SIZE,
  flattenInventoryPages,
  formatMedicineLabel,
  isRowValid,
  mergeServerAndLocalRows,
  paginateRows,
  selectDirtyRows,
  totalPageCount,
  useBulkSave,
  useInventoryList,
  type BulkGridRow,
} from '@/features/inventory-bulk/api/use-bulk-grid'
import type { MedicineSuggestionItem } from '@/shared/api/use-medicine-search'
import { MedicinePicker } from './MedicinePicker'
import { AddRowControl, GridPlaceholder, buildGridColumns, makeRowId, todayIsoDate } from './BulkGridParts'

export const BulkEditGrid = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [rows, setRows] = useState<readonly BulkGridRow[]>([])
  const [page, setPage] = useState(0)
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'success' | 'error'>('idle')
  const bulkSave = useBulkSave()
  const inventoryList = useInventoryList()
  const today = todayIsoDate()
  const hasEditPermission = canSaveInventory(useAuthStore((state) => state.user?.role))

  // Серверные строки — источник истины, локально добавленные/изменённые сохраняются поверх,
  // пока не сохранены (mergeServerAndLocalRows). Следующая серверная страница грузится ПО
  // ТРЕБОВАНИЮ (goToPage) — не при монтировании, иначе у аптеки с тысячами позиций открытие
  // вкладки шлёт десятки запросов подряд.
  const serverRows = flattenInventoryPages(inventoryList.data)
  useEffect(() => {
    setRows((prev) => mergeServerAndLocalRows(serverRows, prev))
  }, [inventoryList.data])

  const totalPages = totalPageCount(rows.length, BULK_GRID_PAGE_SIZE)
  const visibleRows = paginateRows(rows, page, BULK_GRID_PAGE_SIZE)
  const dirtyRows = selectDirtyRows(rows)
  const columns = buildGridColumns(t, {
    today,
    readOnly: !hasEditPermission,
    onChange: handleRowChange,
    onRemove: handleRemoveRow,
  })
  const canSave =
    hasEditPermission &&
    dirtyRows.length > 0 &&
    dirtyRows.every((row) => isRowValid(row, today)) &&
    !bulkSave.isPending

  function handleAddMedicine(item: MedicineSuggestionItem): void {
    const newRow: BulkGridRow = {
      rowId: makeRowId(),
      medicineId: item.medicineId,
      medicineLabel: formatMedicineLabel(item),
      priceTjs: '',
      quantity: '',
      expiryDate: '',
      batchNumber: '',
      isDirty: true,
    }
    setRows((prev) => [...prev, newRow])
    setIsPickerOpen(false)
    setPage(totalPageCount(rows.length + 1, BULK_GRID_PAGE_SIZE) - 1)
  }

  // Переход на страницу, для которой строк ещё не загружено (или на последнюю загруженную) —
  // подгружает следующую серверную страницу, если она есть.
  function goToPage(targetPage: number): void {
    const loadedPages = totalPageCount(rows.length, BULK_GRID_PAGE_SIZE)
    const needsMoreRows = targetPage >= loadedPages - 1
    if (needsMoreRows && inventoryList.hasNextPage && !inventoryList.isFetchingNextPage) {
      void inventoryList.fetchNextPage()
    }
    setPage(targetPage)
  }

  function handleRowChange(rowId: string, patch: Partial<BulkGridRow>): void {
    setRows((prev) => prev.map((row) => (row.rowId === rowId ? { ...row, ...patch, isDirty: true } : row)))
  }

  function handleRemoveRow(rowId: string): void {
    setRows((prev) => prev.filter((row) => row.rowId !== rowId))
  }

  function handleSave(): void {
    setSaveState('idle')
    const savedRowIds = new Set(dirtyRows.map((row) => row.rowId))
    bulkSave.mutate(dirtyRows, {
      onSuccess: (): void => {
        setSaveState('success')
        setRows((prev) => prev.map((row) => (savedRowIds.has(row.rowId) ? { ...row, isDirty: false } : row)))
      },
      onError: (): void => {
        setSaveState('error')
      },
    })
  }

  return (
    <div className="flex flex-col gap-3" data-testid="bulk-edit-grid">
      <p className="text-sm font-medium text-ink">{t('pharmacy.inventory.bulk_edit.grid_title')}</p>

      <AddRowControl
        canEdit={hasEditPermission}
        onClick={() => {
          setIsPickerOpen(true)
        }}
      />

      {isPickerOpen ? (
        <MedicinePicker
          onSelect={handleAddMedicine}
          onCancel={() => {
            setIsPickerOpen(false)
          }}
        />
      ) : null}

      {rows.length === 0 ? (
        <GridPlaceholder
          isPending={inventoryList.isPending}
          isError={inventoryList.isError}
          onRetry={() => {
            void inventoryList.refetch()
          }}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            items={visibleRows}
            getItemKey={(row) => row.rowId}
            aria-label={t('pharmacy.inventory.bulk_edit.grid_title')}
            minWidthPx={640}
            getRowProps={(row) => ({ 'data-testid': 'bulk-grid-row', 'data-row-id': row.rowId })}
          />

          <div className="flex items-center justify-between text-sm text-ink-muted">
            <Button
              type="button"
              variant="ghost"
              disabled={page === 0}
              onClick={() => {
                goToPage(page - 1)
              }}
              data-testid="bulk-grid-prev-page"
            >
              {t('pharmacy.inventory.bulk_edit.grid_prev_page')}
            </Button>
            <span data-testid="bulk-grid-page-info">
              {t('pharmacy.inventory.bulk_edit.grid_page_info', { page: page + 1, totalPages })}
            </span>
            <Button
              type="button"
              variant="ghost"
              disabled={page >= totalPages - 1 && !inventoryList.hasNextPage}
              onClick={() => {
                goToPage(page + 1)
              }}
              data-testid="bulk-grid-next-page"
            >
              {t('pharmacy.inventory.bulk_edit.grid_next_page')}
            </Button>
          </div>
        </>
      )}

      {hasEditPermission && (
        <Button
          type="button"
          disabled={!canSave}
          loading={bulkSave.isPending}
          onClick={handleSave}
          data-testid="bulk-grid-save-button"
        >
          {t('pharmacy.inventory.bulk_edit.grid_save')}
        </Button>
      )}

      {saveState === 'success' ? (
        <p role="status" data-testid="bulk-grid-save-success" className="text-sm text-ink">
          {t('pharmacy.inventory.bulk_edit.grid_save_success')}
        </p>
      ) : null}
      {saveState === 'error' ? (
        <p role="alert" data-testid="bulk-grid-save-error" className="text-sm text-brand-danger">
          {t('pharmacy.inventory.bulk_edit.grid_save_error')}
        </p>
      ) : null}
    </div>
  )
}
