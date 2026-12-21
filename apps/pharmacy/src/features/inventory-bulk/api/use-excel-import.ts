import { useEffect } from 'react'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import type {
  InventoryExcelImportAcceptedResponse,
  InventoryExcelImportMode,
  InventorySyncBatchesByUploadResponse,
} from '@dorutj/contracts'
import { httpPostForm, httpRequestJson, type HttpError } from '@/shared/api/http-client'
import { INVENTORY_LIST_QUERY_KEY } from '@/shared/api/inventory-query-keys'
import { downloadAuthenticatedFile } from '@/shared/api/download-authenticated-file'
import {
  computeAggregateProgress,
  type AggregateProgress,
} from '@/features/inventory-bulk/model/import-progress.model'

const EXCEL_IMPORT_PATH = '/api/v1/inventory-excel-import'
const IMPORT_TEMPLATE_PATH = '/api/v1/inventory-import-template'
const IMPORT_TEMPLATE_FILENAME = 'doru-tj-inventory-template.xlsx'
const ERROR_REPORT_FILENAME = 'doru-tj-inventory-import-errors.xlsx'
export const IMPORT_POLL_INTERVAL_MS = 2000

interface ExcelImportInput {
  readonly file: File
  readonly mode: InventoryExcelImportMode
  /** DTJ-441: аптека сети, выбранная сетевым `pharmacy_admin` — `undefined` для аптека-привязанных ролей. */
  readonly pharmacyId?: string
}

function uploadStatusPath(sourceUploadId: string): string {
  return `/api/v1/inventory-sync-batches/upload/${sourceUploadId}`
}

function errorReportPath(sourceUploadId: string): string {
  return `/api/v1/inventory-sync-batches/${sourceUploadId}/error-report`
}

function excelImportPath(pharmacyId: string | undefined): string {
  return pharmacyId === undefined
    ? EXCEL_IMPORT_PATH
    : `${EXCEL_IMPORT_PATH}?pharmacyId=${encodeURIComponent(pharmacyId)}`
}

async function postExcelImport(input: ExcelImportInput): Promise<InventoryExcelImportAcceptedResponse> {
  const formData = new FormData()
  formData.append('file', input.file)
  formData.append('mode', input.mode)
  return httpPostForm<InventoryExcelImportAcceptedResponse>(excelImportPath(input.pharmacyId), formData)
}

export function useExcelImport(): UseMutationResult<
  InventoryExcelImportAcceptedResponse,
  HttpError,
  ExcelImportInput
> {
  return useMutation<InventoryExcelImportAcceptedResponse, HttpError, ExcelImportInput>({
    mutationKey: ['inventory', 'excel-import'],
    retry: 0,
    mutationFn: postExcelImport,
  })
}

// refetchInterval выключается сам, как только computeAggregateProgress даёт isComplete — иначе опрос продолжался бы бесконечно.
export function useImportBatchesPolling(
  sourceUploadId: string | null,
): UseQueryResult<InventorySyncBatchesByUploadResponse, HttpError> {
  return useQuery<InventorySyncBatchesByUploadResponse, HttpError>({
    queryKey: ['inventory', 'excel-import', 'batches', sourceUploadId],
    queryFn: () =>
      httpRequestJson<InventorySyncBatchesByUploadResponse>(uploadStatusPath(sourceUploadId ?? '')),
    enabled: sourceUploadId !== null,
    refetchInterval: (query) => {
      const batches = query.state.data
      if (batches === undefined) return IMPORT_POLL_INTERVAL_MS
      return computeAggregateProgress(batches).isComplete ? false : IMPORT_POLL_INTERVAL_MS
    },
  })
}

/**
 * Обновляет таблицу остатков, когда импорт ЗАВЕРШИЛСЯ. Ответ на загрузку означает лишь «файл принят»:
 * строки пишет worker позже, поэтому обновление в этот момент показывало остатки до импорта.
 */
export function useRefreshInventoryOnImportComplete(isComplete: boolean): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!isComplete) return
    void queryClient.invalidateQueries({ queryKey: INVENTORY_LIST_QUERY_KEY })
  }, [isComplete, queryClient])
}

export function progressFromBatches(
  batches: InventorySyncBatchesByUploadResponse | undefined,
): AggregateProgress {
  return computeAggregateProgress(batches ?? [])
}

export function downloadInventoryImportTemplate(): Promise<void> {
  return downloadAuthenticatedFile(IMPORT_TEMPLATE_PATH, IMPORT_TEMPLATE_FILENAME)
}

export function downloadImportErrorReport(sourceUploadId: string): Promise<void> {
  return downloadAuthenticatedFile(errorReportPath(sourceUploadId), ERROR_REPORT_FILENAME)
}
