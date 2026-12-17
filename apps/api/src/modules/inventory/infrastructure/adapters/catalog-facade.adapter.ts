/**
 * `CatalogFacadeAdapter` (inventory → catalog) — реализация порта `CatalogFacade` инвентаря
 * поверх публичного фасада `modules/catalog/index.ts` (правило «межмодульно — только через фасад»).
 * SQL (штрихкоды, trigram, порог 0.35) живёт в `catalog`; адаптер только мапит типы.
 */
import { Inject, Injectable } from '@nestjs/common'
import {
  CATALOG_FACADE as CATALOG_MODULE_FACADE,
  type CatalogFacade as CatalogModuleFacade,
} from '@/modules/catalog/index.js'
import {
  CATALOG_FACADE,
  type CatalogFacade,
  type FuzzyCandidate,
  type FuzzyCandidateInput,
} from '@/modules/inventory/application/ports/catalog-facade.port.js'

@Injectable()
export class CatalogFacadeAdapter implements CatalogFacade {
  // Явный @Inject: esbuild (vitest) не эмитит `design:paramtypes` (DTJ-001).
  constructor(@Inject(CATALOG_MODULE_FACADE) private readonly catalog: CatalogModuleFacade) {}

  findMedicineIdsByBarcodes(barcodes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return this.catalog.findMedicineIdsByBarcodes(barcodes)
  }

  async findFuzzyCandidates(
    rows: readonly FuzzyCandidateInput[],
  ): Promise<ReadonlyMap<number, readonly FuzzyCandidate[]>> {
    if (rows.length === 0) return new Map()
    return this.catalog.findFuzzyCandidates(
      rows.map((row) => ({
        rawTradeName: row.rawTradeName,
        rawManufacturerName: row.rawManufacturerName ?? null,
      })),
    )
  }
}

/** DI-привязка порта инвентаря (D-27). */
export const INVENTORY_CATALOG_FACADE_PROVIDER = {
  provide: CATALOG_FACADE,
  useClass: CatalogFacadeAdapter,
} as const
