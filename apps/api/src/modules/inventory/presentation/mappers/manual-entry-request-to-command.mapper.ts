/**
 * Маппер `ManualEntryRequest → IngestInventoryBatchCommand` (SRS-INV-015).
 *
 * Все строки `resolved: true`: `medicineId` уже известен, поэтому use case пропускает матчер (`splitRows`).
 * `internalSku`/`rawTradeName` типом обязательны (рассчитаны на сырые каналы), но конвейером персистенции не читаются;
 * в них пишется `medicineId` — он хотя бы трассируем при отладке.
 *
 * `priceDiram` считается напрямую (`round(priceTjs*100)`), а не `Money.fromDbDecimalTjs`: тот бросает на отрицательной
 * строке (контракт — доверенные данные БД), а отрицательная цена должна дойти до `validateRowForDelta`
 * (`priceDiram < 0n → invalid_price`) и стать построчной ошибкой в `inventory_sync_errors`; иначе пришлось бы
 * синхронизировать `totalRows` (инвариант `acceptedRows+rejectedRows===totalRows`). Нулевая цена этой проверкой не отклоняется.
 *
 * `op: 'delete'` — доменной операции «удалить лот» нет, поэтому форсируется `quantity=0` (`applyDelta`): для FEFO-выборки
 * это эквивалентно удалению. Доменный метод `remove()` потребует отдельного решения.
 */
import type { ManualEntryRequest, ManualEntryRow } from '@dorutj/contracts'
import type {
  IngestInventoryBatchCommand,
  IngestRowInput,
} from '@/modules/inventory/application/use-cases/ingest-inventory-batch-with-matching.use-case.js'

const DIRAMS_PER_TJS = 100

function batchNumberOrDefault(row: ManualEntryRow, medicineId: string, todayIso: string): string {
  return row.batchNumber ?? `MANUAL-${medicineId}-${todayIso}`
}

export function toIngestRowInput(row: ManualEntryRow, rowIndexInBatch: number, todayIso: string): IngestRowInput {
  return {
    rowIndex: rowIndexInBatch,
    internalSku: row.medicineId,
    rawBarcode: null,
    rawTradeName: row.medicineId,
    rawDosageForm: null,
    rawDosageStrength: null,
    rawManufacturerName: null,
    priceDiram: BigInt(Math.round(row.priceTjs * DIRAMS_PER_TJS)),
    quantity: row.op === 'delete' ? 0 : row.quantity,
    expiresAtIso: row.expiryDate,
    batchNumber: batchNumberOrDefault(row, row.medicineId, todayIso),
    resolved: true,
    resolvedMedicineId: row.medicineId,
  }
}

export function toCommand(input: {
  readonly dto: ManualEntryRequest
  readonly pharmacyId: string
  readonly batchId: string
  readonly todayIso: string
}): IngestInventoryBatchCommand {
  return {
    batchId: input.batchId,
    pharmacyId: input.pharmacyId,
    syncType: 'delta',
    fullSyncSessionId: null,
    isLastPage: true,
    rows: input.dto.rows.map((row, rowIndex) => toIngestRowInput(row, rowIndex, input.todayIso)),
  }
}

export const ManualEntryRequestToCommandMapper = { toCommand }
