/**
 * `CompositeInventoryMatcherService` (SRS-INV-019..027, D-06) — composite-матчинг строк батча в два этапа.
 *
 * `matchBatch()` (шаги 1-2, первое совпадение побеждает, SRS-INV-020): валидация штрихкода (`Barcode.parse`, не бросает),
 * кэш `pharmacy_sku_mapping` (батчевый запрос), точное совпадение по глобальному EAN-13 без префикса `2` через
 * `CatalogFacade.findMedicineIdsByBarcodes` (успех → upsert в кэш, `exact_barcode`), иначе `needs_fuzzy`.
 * Внутренние штрихкоды с префиксом `2` (D-06) по `medicines.barcode` не сопоставляются: разные сети пересеклись бы.
 *
 * `resolveFuzzyCandidates()` (шаги 3-5, SRS-INV-024..027): trigram-поиск, топ-5 кандидатов на строку; отбрасываются
 * `combinedScore < MIN_FUZZY_SCORE = 0.35` (SRS-DB-018) и кандидаты с неэквивалентной дозировкой
 * (`Dosage.parse(...).isEquivalentTo(...)`) даже при высоком score. Один кандидат — `matched`; ≥2 с разрывом топ-1/топ-2
 * < `AMBIGUITY_GAP = 0.05` — `unmatched: ambiguous`; иначе `matched` с топ-1.
 *
 * Сервис не пишет в БД (правило `02` §3): персистенция `inventory_sync_errors`/`catalog_match_queue` — на use case;
 * здесь только резолюция и `OutboxPort.append(event)` (SRS-DOM-151).
 */
import { Barcode } from '@/shared-kernel/domain/value-objects/barcode.vo.js'
import { Dosage } from '@/shared-kernel/domain/value-objects/dosage.vo.js'
import { Inject, Injectable, Optional } from '@nestjs/common'
import {
  PHARMACY_SKU_MAPPING_REPOSITORY,
  type PharmacySkuMappingRepository,
} from '../ports/pharmacy-sku-mapping.repository.port.js'
import {
  CATALOG_FACADE,
  type CatalogFacade,
  type FuzzyCandidate,
  type FuzzyCandidateInput,
} from '../ports/catalog-facade.port.js'
import {
  INVENTORY_OUTBOX,
  type InventoryOutboxPort,
  type UnmatchedInventoryRowEvent,
} from '../ports/inventory-outbox.port.js'

/** Строка входа — сырая из use case (после парсинга VO `InventoryBatchUpsertRow`). */
export interface UnresolvedRowInput {
  readonly rowIndex: number
  readonly internalSku: string
  readonly rawBarcode: string | null
}

/** Строка, переданная в fuzzy-резолюцию (DTJ-147). */
export interface NeedsFuzzyRow extends UnresolvedRowInput {
  readonly rawTradeName: string
  readonly rawDosageForm: string | null
  readonly rawDosageStrength: string | null
  readonly rawManufacturerName: string | null
}

export type MatchResult =
  | {
      readonly row: UnresolvedRowInput
      readonly outcome: 'cached' | 'exact_barcode'
      readonly medicineId: string
    }
  | { readonly row: UnresolvedRowInput; readonly outcome: 'needs_fuzzy' }

export type FuzzyMatchResult =
  | { readonly row: NeedsFuzzyRow; readonly outcome: 'matched'; readonly medicineId: string }
  | {
      readonly row: NeedsFuzzyRow
      readonly outcome: 'unmatched'
      readonly reason: 'no_candidate' | 'ambiguous'
    }

const MIN_FUZZY_SCORE = 0.35
const AMBIGUITY_GAP = 0.05
const MAX_CANDIDATES_PER_ROW = 5

@Injectable()
export class CompositeInventoryMatcherService {
  constructor(
    @Inject(PHARMACY_SKU_MAPPING_REPOSITORY)
    private readonly skuMappingRepository: PharmacySkuMappingRepository,
    @Optional()
    @Inject(CATALOG_FACADE)
    private readonly catalogFacade: CatalogFacade | null,
    @Inject(INVENTORY_OUTBOX) private readonly outbox: InventoryOutboxPort,
  ) {}

  /** ШАГИ 1-2 (DTJ-146). */
  async matchBatch(
    pharmacyId: string,
    rows: readonly UnresolvedRowInput[],
  ): Promise<readonly MatchResult[]> {
    if (rows.length === 0) {
      return []
    }
    const barcodeByRowIndex = this.classifyBarcodes(rows)
    const cached = await this.skuMappingRepository.findManyByPharmacyAndSkus(
      pharmacyId,
      rows.map((row) => row.internalSku),
    )
    const exactMatches = await this.findExactBarcodeMatches(rows, cached, barcodeByRowIndex)
    return this.buildExactResults({
      rows,
      cached,
      barcodeByRowIndex,
      exactMatches,
      pharmacyId,
    })
  }

  /**
   * ШАГИ 3-4 (DTJ-147). Батчевый fuzzy-поиск для ВСЕХ строк с
   * `outcome: 'needs_fuzzy'` — ОДИН вызов `findFuzzyCandidates` на ВСЮ
   * пачку (SRS-INV-052 п.2). Успешные fuzzy-матчи обновляют кэш
   * (`matchedVia='fuzzy_trigram'`, SRS-INV-023). Несматченные строки
   * отправляют `UnmatchedInventoryRowEvent` в outbox (SRS-INV-027).
   */
  async resolveFuzzyCandidates(
    pharmacyId: string,
    rows: readonly NeedsFuzzyRow[],
  ): Promise<readonly FuzzyMatchResult[]> {
    if (rows.length === 0) {
      return []
    }
    const candidatesByIndex = await this.fetchFuzzyCandidates(rows)
    // Резолвинг синхронный (без I/O) — считаем ВСЕ строки сразу, чтобы
    // порядок `results` не зависел от порядка завершения side-эффектов ниже.
    const resolvedRows = rows.map((row, i) => ({
      row,
      resolved: this.resolveOneRow(row, candidatesByIndex.get(i) ?? []),
    }))
    // Side-эффекты (upsert per-row) независимы между строками (разные
    // internalSku) — выполняются параллельно, а не последовательно в цикле.
    await Promise.all(
      resolvedRows.map(({ row, resolved }) => {
        if (resolved.outcome === 'matched') {
          return this.skuMappingRepository.upsert({
            pharmacyId,
            internalSku: row.internalSku,
            medicineId: resolved.medicineId,
            matchedVia: 'name_fuzzy',
          })
        }
        this.outbox.append(this.buildUnmatchedEvent(pharmacyId, row, resolved.reason))
        return Promise.resolve()
      }),
    )
    return resolvedRows.map(({ resolved }) => resolved)
  }

  /** ШАГ 1: парсинг `Barcode` для каждой строки (без I/O). */
  private classifyBarcodes(
    rows: readonly UnresolvedRowInput[],
  ): ReadonlyMap<number, Barcode | null> {
    const result = new Map<number, Barcode | null>()
    for (const row of rows) {
      result.set(row.rowIndex, row.rawBarcode !== null ? Barcode.parse(row.rawBarcode) : null)
    }
    return result
  }

  /** ШАГ 2.2: батчевый запрос `CatalogFacade` для строк без кэша. */
  private async findExactBarcodeMatches(
    rows: readonly UnresolvedRowInput[],
    cached: ReadonlyMap<string, unknown>,
    barcodeByRowIndex: ReadonlyMap<number, Barcode | null>,
  ): Promise<ReadonlyMap<string, string>> {
    if (this.catalogFacade === null) return new Map()
    const candidates: string[] = []
    let hasEligibleRow = false
    for (const row of rows) {
      if (cached.has(row.internalSku)) continue
      const barcode = barcodeByRowIndex.get(row.rowIndex)
      if (barcode === undefined || barcode === null) continue
      hasEligibleRow = true
      // D-06: контрольная цифра EAN-13 не сходится ИЛИ префикс "2" (внутренний
      // код продавца, не глобальный GTIN) — позиция не участвует в точном
      // совпадении и идёт дальше по цепочке (chain_id, internal_sku) -> fuzzy -> catalog_match_queue.
      if (!barcode.isValidEan13() || barcode.isInternalPrefix()) continue
      candidates.push(barcode.rawValue)
    }
    // Батч содержит хотя бы одну не-кэшированную строку со штрихкодом — вызов
    // делается ВСЕГДА (даже с пустым списком после D-06-фильтрации), чтобы
    // отличать «нечего проверять» (0 вызовов) от «проверили — ничего не прошло
    // фильтр» (1 вызов с []).
    if (!hasEligibleRow) return new Map()
    return this.catalogFacade.findMedicineIdsByBarcodes(candidates)
  }

  /** ШАГ 2.3: собрать `MatchResult` + записать успешные точные в кэш. */
  private async buildExactResults(input: {
    readonly rows: readonly UnresolvedRowInput[]
    readonly cached: ReadonlyMap<
      string,
      { readonly medicineId: string; readonly matchedVia: 'barcode' | 'name_fuzzy' | 'manual_resolve' }
    >
    readonly barcodeByRowIndex: ReadonlyMap<number, Barcode | null>
    readonly exactMatches: ReadonlyMap<string, string>
    readonly pharmacyId: string
  }): Promise<readonly MatchResult[]> {
    // Строки независимы (разные internalSku) — резолвятся параллельно,
    // а не последовательно в цикле с await.
    return Promise.all(input.rows.map((row) => this.resolveExactRow(row, input)))
  }

  /** Один ряд ШАГА 2.3: cache-hit → exact-barcode-hit → needs_fuzzy. */
  private async resolveExactRow(
    row: UnresolvedRowInput,
    input: {
      readonly cached: ReadonlyMap<
        string,
        { readonly medicineId: string; readonly matchedVia: 'barcode' | 'name_fuzzy' | 'manual_resolve' }
      >
      readonly barcodeByRowIndex: ReadonlyMap<number, Barcode | null>
      readonly exactMatches: ReadonlyMap<string, string>
      readonly pharmacyId: string
    },
  ): Promise<MatchResult> {
    const cachedEntry = input.cached.get(row.internalSku)
    if (cachedEntry !== undefined) {
      return { row, outcome: 'cached', medicineId: cachedEntry.medicineId }
    }
    const barcode = input.barcodeByRowIndex.get(row.rowIndex)
    if (barcode === undefined || barcode === null || !barcode.isValidEan13() || barcode.isInternalPrefix()) {
      return { row, outcome: 'needs_fuzzy' }
    }
    const medicineId = input.exactMatches.get(barcode.rawValue)
    if (medicineId === undefined) {
      return { row, outcome: 'needs_fuzzy' }
    }
    await this.skuMappingRepository.upsert({
      pharmacyId: input.pharmacyId,
      internalSku: row.internalSku,
      medicineId,
      matchedVia: 'barcode',
    })
    return { row, outcome: 'exact_barcode', medicineId }
  }

  /** ШАГ 3: батчевый fuzzy-запрос (если `CatalogFacade` доступен). */
  private async fetchFuzzyCandidates(
    rows: readonly NeedsFuzzyRow[],
  ): Promise<ReadonlyMap<number, readonly FuzzyCandidate[]>> {
    if (this.catalogFacade === null) return new Map()
    // `NeedsFuzzyRow` всегда несёт эти поля (тип `string | null`, без
    // `undefined`) — условный spread был мёртвым кодом, всегда true.
    const inputs: FuzzyCandidateInput[] = rows.map((row) => ({
      rawTradeName: row.rawTradeName,
      rawDosageForm: row.rawDosageForm,
      rawDosageStrength: row.rawDosageStrength,
      rawManufacturerName: row.rawManufacturerName,
    }))
    return this.catalogFacade.findFuzzyCandidates(inputs)
  }

  /** ШАГИ 4-5: фильтр по `combinedScore` + дозировка + неоднозначность. */
  private resolveOneRow(
    row: NeedsFuzzyRow,
    candidates: readonly FuzzyCandidate[],
  ): FuzzyMatchResult {
    const top = candidates.slice(0, MAX_CANDIDATES_PER_ROW)
    const filtered = top
      .filter((c) => c.combinedScore >= MIN_FUZZY_SCORE)
      .filter((c) => this.dosageEquivalent(row.rawDosageStrength, c.dosageStrength))
    if (filtered.length === 0) {
      return { row, outcome: 'unmatched', reason: 'no_candidate' }
    }
    if (filtered.length === 1) {
      const winner = filtered[0]
      if (winner === undefined) {
        return { row, outcome: 'unmatched', reason: 'no_candidate' }
      }
      return { row, outcome: 'matched', medicineId: winner.medicineId }
    }
    const top1 = filtered[0]
    const top2 = filtered[1]
    if (top1 === undefined || top2 === undefined) {
      return { row, outcome: 'unmatched', reason: 'no_candidate' }
    }
    if (top1.combinedScore - top2.combinedScore < AMBIGUITY_GAP) {
      return { row, outcome: 'unmatched', reason: 'ambiguous' }
    }
    return { row, outcome: 'matched', medicineId: top1.medicineId }
  }

  /** Дозировочный фильтр (SRS-INV-025). Несовпадение → false. */
  private dosageEquivalent(rowDosage: string | null, candidateDosage: string): boolean {
    if (rowDosage === null) return true
    const rowResult = Dosage.parse(rowDosage)
    const candidateResult = Dosage.parse(candidateDosage)
    if (!rowResult.ok || !candidateResult.ok) return false
    return rowResult.value.isEquivalentTo(candidateResult.value)
  }

  /** Outbox-событие для несматченной строки (SRS-INV-027, SRS-DOM-151). */
  private buildUnmatchedEvent(
    pharmacyId: string,
    row: NeedsFuzzyRow,
    reason: 'no_candidate' | 'ambiguous',
  ): UnmatchedInventoryRowEvent {
    return {
      eventType: 'inventory.row.unmatched',
      pharmacyId,
      rawRowPayload: {
        internalSku: row.internalSku,
        rawBarcode: row.rawBarcode,
        rawTradeName: row.rawTradeName,
        rawDosageForm: row.rawDosageForm,
        rawDosageStrength: row.rawDosageStrength,
        rawManufacturerName: row.rawManufacturerName,
      },
      reason,
    }
  }
}
