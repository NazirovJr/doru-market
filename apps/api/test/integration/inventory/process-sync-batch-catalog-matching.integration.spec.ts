/**
 * Регресс «импорт Excel/CSV не завершается»: `CompositeInventoryMatcherService` получал `CATALOG_FACADE`
 * как `@Optional()` и НИГДЕ не забинденный токен, `POST /internal/inventory/sync-batches/:id/process`
 * падал `Cannot read properties of undefined (reading 'findMedicineIdsByBarcodes')`, батч оставался `queued`.
 *
 * Тест поднимает РЕАЛЬНЫЙ `InventoryModule` (+ `CatalogModule`) с живым Postgres: батч из трёх сырых строк —
 * известный штрихкод (exact_barcode), название с опечаткой (fuzzy trigram, порог 0.35) и мусор (unmatched) —
 * обрабатывается через HTTP, а не остаётся `queued`.
 */
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { deriveSeedBarcode } from '@/db/seed/seed-barcode.js'
import {
  createTestApp,
  TEST_INTERNAL_API_KEY,
  type TestApp,
} from '../admin/__tests__/pharmacy-api-keys-test-app.js'

const TEST_DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://test:test@localhost:5432/dorutj_test'
const PROBE_TIMEOUT_MS = 1_500
const CATEGORY_SLUG = 'root-itest-sync-matching'

async function isPostgresReachable(url: string): Promise<boolean> {
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: PROBE_TIMEOUT_MS })
  try {
    await pool.query('SELECT 1')
    return true
  } catch {
    return false
  } finally {
    await pool.end().catch(() => undefined)
  }
}

const postgresAvailable = await isPostgresReachable(TEST_DATABASE_URL)

interface ProcessBody {
  readonly data: {
    readonly batchId: string
    readonly status: string
    readonly acceptedRows: number
    readonly rejectedRows: number
  }
}

function rawPayload(sku: string, overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    internal_sku: sku,
    raw_barcode: null,
    raw_trade_name: 'x',
    raw_dosage_form: 'таблетки',
    raw_dosage_strength: '500 мг',
    raw_manufacturer_name: null,
    price_diram: 1500,
    quantity: 10,
    expires_at: '2031-12-31',
    batch_number: `LOT-${sku}`,
    ...overrides,
  }
}

describe.skipIf(!postgresAvailable)(
  'POST /internal/inventory/sync-batches/:id/process — матчинг через каталог',
  () => {
    let pool: Pool
    let ctx: TestApp
    const pharmacyId = randomUUID()
    const batchId = randomUUID()
    const medicineIds: string[] = []
    let barcodeMedicineId = ''
    let fuzzyMedicineId = ''
    const barcode = deriveSeedBarcode('Qwertamol Itest', '500 мг', 'Itest Pharma')

    async function seedMedicine(m: {
      readonly tradeName: string
      readonly manufacturer: string
      readonly categoryId: number
      readonly code: string | null
    }): Promise<string> {
      const id = randomUUID()
      await pool.query(
        `INSERT INTO medicines
         (id, trade_name, inn_name, category_id, dosage_form, dosage_form_class, dosage_strength,
          manufacturer_country, manufacturer_name, is_prescription_required, control_category,
          is_published, requires_cold_chain, is_globally_identifiable_by_barcode, barcode)
       VALUES ($1, $2, $3, $4, 'таблетки', 'tablet', '500 мг', 'Tajikistan', $5, false, 'none', true, false, true, $6)`,
        [id, m.tradeName, `INN ${m.tradeName}`, m.categoryId, m.manufacturer, m.code],
      )
      medicineIds.push(id)
      return id
    }

    beforeAll(async () => {
      pool = new Pool({ connectionString: TEST_DATABASE_URL })
      const category = await pool.query<{ id: number }>(
        `INSERT INTO categories (slug, name_tj, name_ru, name_en, commission_category, sort_order, is_active)
       VALUES ($1, 'Корень', 'Root', 'Root', 'otc', 0, true)
       ON CONFLICT (slug) DO UPDATE SET slug = excluded.slug RETURNING id`,
        [CATEGORY_SLUG],
      )
      const categoryId = category.rows[0]?.id ?? 0
      barcodeMedicineId = await seedMedicine({
        tradeName: 'Qwertamol Itest',
        manufacturer: 'Itest Pharma',
        categoryId,
        code: barcode,
      })
      fuzzyMedicineId = await seedMedicine({
        tradeName: 'Zyxolamin Forte',
        manufacturer: 'Fuzzy Itest Labs',
        categoryId,
        code: null,
      })
      await pool.query(
        `INSERT INTO pharmacies (id, name, address_text, latitude, longitude, phone)
       VALUES ($1, 'Itest Pharmacy Sync Matching', 'Dushanbe, itest', 38.5598, 68.787, '+992900000777')`,
        [pharmacyId],
      )
      await pool.query(
        `INSERT INTO inventory_sync_batch (id, pharmacy_id, channel, sync_type, total_rows) VALUES ($1, $2, 'excel', 'delta', 3)`,
        [batchId, pharmacyId],
      )
      const rows = [
        rawPayload('SKU-EXACT', { raw_barcode: barcode, raw_trade_name: 'что-то совсем другое' }),
        rawPayload('SKU-FUZZY', {
          raw_trade_name: 'Zyxolamin Forte tabl',
          raw_manufacturer_name: 'Fuzzy Itest Labs',
        }),
        rawPayload('SKU-JUNK', { raw_trade_name: 'Ёёёё Щщщщ 0000' }),
      ]
      for (const [rowIndex, payload] of rows.entries()) {
        await pool.query(
          'INSERT INTO inventory_sync_raw_items (batch_id, row_index, payload) VALUES ($1, $2, $3)',
          [batchId, rowIndex, JSON.stringify(payload)],
        )
      }
      ctx = await createTestApp()
    }, 60_000)

    afterAll(async () => {
      await pool.query('DELETE FROM inventory_sync_errors WHERE batch_id = $1', [batchId])
      await pool.query('DELETE FROM pharmacy_inventory WHERE pharmacy_id = $1', [pharmacyId])
      await pool.query('DELETE FROM pharmacy_sku_mapping WHERE pharmacy_id = $1', [pharmacyId])
      await pool
        .query('DELETE FROM inventory_outbox WHERE payload::text LIKE $1', [`%${pharmacyId}%`])
        .catch(() => undefined)
      await pool.query('DELETE FROM inventory_sync_batch WHERE id = $1', [batchId])
      await pool.query('DELETE FROM pharmacies WHERE id = $1', [pharmacyId])
      await pool.query('DELETE FROM medicines WHERE id = ANY($1)', [medicineIds])
      await pool.query('DELETE FROM categories WHERE slug = $1', [CATEGORY_SLUG])
      await ctx.close()
      await pool.end().catch(() => undefined)
    })

    it('батч не застревает в queued: штрихкод и fuzzy-название сматчены, мусор — отклонён', async () => {
      const response = await request(ctx.httpServer)
        .post(`/api/v1/internal/inventory/sync-batches/${batchId}/process`)
        .set('x-internal-api-key', TEST_INTERNAL_API_KEY)
      expect(response.status).toBe(200)
      const body = response.body as ProcessBody
      expect(body.data).toMatchObject({
        batchId,
        status: 'completed_partial_success',
        acceptedRows: 2,
        rejectedRows: 1,
      })

      const batch = await pool.query<{ status: string }>(
        'SELECT status FROM inventory_sync_batch WHERE id = $1',
        [batchId],
      )
      expect(batch.rows[0]?.status).toBe('completed_partial_success')

      const stock = await pool.query<{ medicine_id: string }>(
        'SELECT medicine_id FROM pharmacy_inventory WHERE pharmacy_id = $1',
        [pharmacyId],
      )
      expect(stock.rows.map((r) => r.medicine_id).sort()).toEqual([barcodeMedicineId, fuzzyMedicineId].sort())

      const mapping = await pool.query<{ internal_sku: string; medicine_id: string; matched_via: string }>(
        'SELECT internal_sku, medicine_id, matched_via FROM pharmacy_sku_mapping WHERE pharmacy_id = $1',
        [pharmacyId],
      )
      const bySku = new Map(mapping.rows.map((r) => [r.internal_sku, r]))
      expect(bySku.get('SKU-EXACT')).toMatchObject({ medicine_id: barcodeMedicineId, matched_via: 'barcode' })
      expect(bySku.get('SKU-FUZZY')).toMatchObject({
        medicine_id: fuzzyMedicineId,
        matched_via: 'name_fuzzy',
      })
      expect(bySku.has('SKU-JUNK')).toBe(false)
    })
  },
)
