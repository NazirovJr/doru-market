/**
 * Drizzle-реализация `CatalogMatchingRepository` (SRS-INV-022/024, SRS-DB-018).
 *
 * Штрихкоды — `medicines.barcode`, один `WHERE barcode IN (...)` (индекс `ux_medicines_barcode`).
 * Fuzzy — один запрос: строки входа разворачиваются `unnest(...) WITH ORDINALITY`, на каждую
 * `LATERAL`-подзапрос считает `similarity(trade_name) + 0.5 * similarity(manufacturer_name)`,
 * фильтрует по порогу 0.35 и берёт топ-5. Формула не сводится к одному `%`-предикату
 * (производитель может добрать балл), поэтому GIN `ix_medicines_trade_name_trgm` планировщик
 * не использует — полный проход по справочнику на строку; допустимо для R1 (≈10k записей).
 */
import { Inject, Injectable } from '@nestjs/common'
import { inArray, sql, type SQL } from 'drizzle-orm'
import { DRIZZLE_DB, type DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { medicines } from '@/db/schema/medicines.js'
import {
  CATALOG_MATCH_FUZZY_THRESHOLD,
  CATALOG_MATCH_FUZZY_TOP_N,
  type CatalogMatchingRepository,
  type FuzzyMatchCandidate,
  type FuzzyMatchInput,
} from '@/modules/catalog/application/ports/catalog-matching.repository.port.js'

interface FuzzyRow {
  readonly idx: number | string
  readonly id: string
  readonly dosage_strength: string
  readonly score: number | string
}

@Injectable()
export class CatalogMatchingRepositoryAdapter implements CatalogMatchingRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  async findMedicineIdsByBarcodes(barcodes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const unique = [...new Set(barcodes)]
    if (unique.length === 0) return new Map()
    const rows = await this.db
      .select({ id: medicines.id, barcode: medicines.barcode })
      .from(medicines)
      .where(inArray(medicines.barcode, unique))
      .orderBy(medicines.id)
    const out = new Map<string, string>()
    for (const row of rows) {
      if (row.barcode !== null && !out.has(row.barcode)) out.set(row.barcode, row.id)
    }
    return out
  }

  async findFuzzyCandidates(
    rows: readonly FuzzyMatchInput[],
  ): Promise<ReadonlyMap<number, readonly FuzzyMatchCandidate[]>> {
    const out = new Map<number, FuzzyMatchCandidate[]>()
    // Строки с пустым названием не ищем; индексы входа сохраняются через `positions`.
    const positions: number[] = []
    const trades: string[] = []
    const manufacturers: string[] = []
    rows.forEach((row, index) => {
      const trade = row.rawTradeName.trim()
      if (trade.length === 0) return
      positions.push(index)
      trades.push(trade)
      manufacturers.push(row.rawManufacturerName?.trim() ?? '')
    })
    if (positions.length === 0) return out
    const result = await this.db.execute(sql`
      SELECT r.idx AS idx, m.id AS id, m.dosage_strength AS dosage_strength, m.score AS score
      FROM unnest(${textArray(trades)}, ${textArray(manufacturers)}) WITH ORDINALITY AS r(trade, manufacturer, idx)
      CROSS JOIN LATERAL (
        SELECT c.id, c.dosage_strength,
               similarity(c.trade_name, r.trade) + 0.5 * similarity(c.manufacturer_name, r.manufacturer) AS score
        FROM medicines c
        WHERE similarity(c.trade_name, r.trade) + 0.5 * similarity(c.manufacturer_name, r.manufacturer)
              >= ${CATALOG_MATCH_FUZZY_THRESHOLD}
        ORDER BY score DESC, c.id
        LIMIT ${CATALOG_MATCH_FUZZY_TOP_N}
      ) m
      ORDER BY r.idx, m.score DESC, m.id
    `)
    for (const row of extractRows(result)) {
      const position = positions[Number(row.idx) - 1]
      if (position === undefined) continue
      const list = out.get(position) ?? []
      list.push({ medicineId: row.id, combinedScore: Number(row.score), dosageStrength: row.dosage_strength })
      out.set(position, list)
    }
    return out
  }
}

/** node-pg/Drizzle разворачивает JS-массив в кортеж `($1, $2)`, поэтому `text[]` собираем явно. */
function textArray(values: readonly string[]): SQL {
  return sql`ARRAY[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`
}

function extractRows(result: unknown): readonly FuzzyRow[] {
  if (Array.isArray(result)) return result as FuzzyRow[]
  if (result !== null && typeof result === 'object' && 'rows' in result) {
    const rows: unknown = (result as Record<string, unknown>).rows
    if (Array.isArray(rows)) return rows as FuzzyRow[]
  }
  return []
}
