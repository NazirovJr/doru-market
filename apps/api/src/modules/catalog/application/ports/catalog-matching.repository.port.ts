/**
 * Порт `CatalogMatchingRepository` — батчевые запросы к `medicines` для матчинга строк
 * инвентаря аптеки (SRS-INV-022/024). Используется `CatalogFacadeImpl.findMedicineIdsByBarcodes`
 * и `findFuzzyCandidates`; SQL живёт на стороне `catalog` (контракт —
 * `inventory/application/ports/catalog-facade.port.ts`).
 */

/** Порог `similarity` для матчинга (SRS-DB-018). */
export const CATALOG_MATCH_FUZZY_THRESHOLD = 0.35
/** Топ-N кандидатов на строку (SRS-INV-024). */
export const CATALOG_MATCH_FUZZY_TOP_N = 5

export const CATALOG_MATCHING_REPOSITORY = Symbol.for('@dorutj/catalog/catalog-matching-repository')

/** Строка для fuzzy-поиска. */
export interface FuzzyMatchInput {
  readonly rawTradeName: string
  readonly rawManufacturerName?: string | null
}

/** Кандидат: `similarity(trade_name) + 0.5 * similarity(manufacturer_name)`. */
export interface FuzzyMatchCandidate {
  readonly medicineId: string
  readonly combinedScore: number
  readonly dosageStrength: string
}

export interface CatalogMatchingRepository {
  /** ОДИН запрос на все штрихкоды: `barcode → medicineId`. */
  findMedicineIdsByBarcodes(barcodes: readonly string[]): Promise<ReadonlyMap<string, string>>
  /** ОДИН запрос на все строки (`unnest` + `LATERAL`): `индекс строки → топ-5 кандидатов`. */
  findFuzzyCandidates(
    rows: readonly FuzzyMatchInput[],
  ): Promise<ReadonlyMap<number, readonly FuzzyMatchCandidate[]>>
}
