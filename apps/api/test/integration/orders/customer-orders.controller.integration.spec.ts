/**
 * `GET /api/v1/orders/mine` и `GET /api/v1/orders/mine/:id` («Мои заказы» покупателя) — Supertest против
 * реального Postgres. Проверяет владение (чужой заказ → 404), тенант-скоуп (другой тенант → 404),
 * роль (персонал → 403) и аутентификацию (гость → 401), пагинацию и действия заказа.
 */
import { randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import request from 'supertest'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { JWT_SIGNER, type JwtSignerPort } from '@/modules/auth/index.js'
import { createTestApp, type TestApp } from './__tests__/test-app.js'

const TEST_DATABASE_URL =
  process.env.ORDERS_TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgres://test:test@localhost:5432/dorutj_test'
const PROBE_TIMEOUT_MS = 1_500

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

interface ErrorBody {
  readonly error: { readonly code: string }
}
interface SuccessBody<T> {
  readonly data: T
  readonly meta?: { readonly pagination?: { readonly nextCursor: string | null; readonly hasMore: boolean; readonly limit: number } }
}
interface ListItemBody {
  readonly id: string
  readonly orderNumber: string
  readonly status: string
  readonly pharmacyName: string | null
  readonly totalAmountDiram: number
  readonly itemsCount: number
}
interface DetailBody {
  readonly id: string
  readonly status: string
  readonly totalAmountDiram: number
  readonly deliveryFeeDiram: number
  readonly pharmacy: { readonly name: string; readonly address: string } | null
  readonly items: readonly { readonly medicineName: string; readonly unitPriceDiram: number; readonly quantity: number }[]
  readonly statusHistory: readonly { readonly status: string }[]
  readonly actions: { readonly canCancel: boolean; readonly canRequestReturn: boolean }
}

const TENANT_ID = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4'
const OTHER_TENANT_ID = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5'

let orderNumberSeq = 0
function nextOrderNumber(): string {
  orderNumberSeq += 1
  return `DTJ-261216-${String(orderNumberSeq).padStart(5, '0')}`
}

describe.skipIf(!postgresAvailable)('GET /orders/mine — Supertest integration (B4)', () => {
  let pool: Pool
  let ctx: TestApp
  let httpServer: Server
  let jwtSigner: JwtSignerPort
  let chainId: string
  let pharmacyId: string
  let categoryId: number
  let medicineId: string
  let customerId: string
  let otherCustomerId: string
  const createdOrderIds: string[] = []
  const createdUserIds: string[] = []
  const createdBatchIds: string[] = []

  async function seedUser(role: 'customer' | 'pharmacist', tenantId = TENANT_ID): Promise<string> {
    const id = randomUUID()
    await pool.query(`INSERT INTO users (id, tenant_id, role) VALUES ($1, $2, $3)`, [id, tenantId, role])
    createdUserIds.push(id)
    return id
  }

  async function seedOrder(options: {
    readonly customer: string
    readonly tenantId?: string
    readonly status?: string
    readonly createdAt?: string
    readonly deliveredAt?: string
  }): Promise<string> {
    const orderId = randomUUID()
    const batch = await pool.query<{ id: string }>(
      `INSERT INTO pharmacy_inventory (id, pharmacy_id, medicine_id, price, quantity, expires_at, batch_number)
       VALUES (gen_random_uuid(), $1, $2, 1000, 10, CURRENT_DATE + INTERVAL '1 year', $3) RETURNING id`,
      [pharmacyId, medicineId, `BATCH-B4-${randomUUID().slice(0, 8)}`],
    )
    const batchId = batch.rows[0]?.id
    if (batchId === undefined) throw new Error('seedOrder: no batch id')
    createdBatchIds.push(batchId)
    await pool.query(
      `INSERT INTO orders
         (id, order_number, customer_id, pharmacy_id, status, payment_method, items_total_tjs, delivery_fee_tjs,
          total_amount_tjs, delivery_address, tenant_id, checkout_attempt_id, created_at, delivered_at)
       VALUES ($1, $2, $3, $4, $5, 'alif_mobi', 20.50, 5.00, 25.50, 'Dushanbe, Rudaki 1', $6, $7,
               COALESCE($8::timestamptz, NOW()), $9::timestamptz)`,
      [
        orderId,
        nextOrderNumber(),
        options.customer,
        pharmacyId,
        options.status ?? 'paid_escrow',
        options.tenantId ?? TENANT_ID,
        randomUUID(),
        options.createdAt ?? null,
        options.deliveredAt ?? null,
      ],
    )
    await pool.query(
      `INSERT INTO order_items
         (id, order_id, medicine_id, unit_price_tjs, quantity, total_price_tjs, commission_bps, platform_fee_diram, inventory_batch_id, fulfillment_status)
       VALUES (gen_random_uuid(), $1, $2, 10.25, 2, 20.50, 800, 160, $3, 'pending')`,
      [orderId, medicineId, batchId],
    )
    createdOrderIds.push(orderId)
    return orderId
  }

  function token(sub: string, role: 'customer' | 'pharmacist' = 'customer', tenantId: string = TENANT_ID): string {
    return jwtSigner.sign({ sub, role, tenantId, pharmacyId: null, chainId: null, sessionId: randomUUID() })
  }

  function get(path: string, bearer?: string): request.Test {
    const req = request(httpServer).get(path)
    return bearer === undefined ? req : req.set('Authorization', `Bearer ${bearer}`)
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL })
    for (const [id, slug] of [
      [TENANT_ID, 'test-customer-orders-b4'],
      [OTHER_TENANT_ID, 'test-customer-orders-b4-other'],
    ] as const) {
      await pool.query(`INSERT INTO tenants (id, slug, is_neutral) VALUES ($1, $2, false) ON CONFLICT (id) DO NOTHING`, [id, slug])
    }
    chainId = randomUUID()
    await pool.query(
      `INSERT INTO pharmacy_chains (id, name, legal_entity_name, tin_inn, status) VALUES ($1, 'B4 Chain', 'B4 Chain LLC', $2, 'active')`,
      [chainId, `TIN-B4-${randomUUID().slice(0, 8)}`],
    )
    pharmacyId = randomUUID()
    await pool.query(
      `INSERT INTO pharmacies (id, chain_id, name, address_text, latitude, longitude, phone, status)
       VALUES ($1, $2, 'Аптека B4', 'Dushanbe, Somoni 5', 38.5598, 68.7870, '+992900000004', 'active')`,
      [pharmacyId, chainId],
    )
    const category = await pool.query<{ id: number }>(
      `INSERT INTO categories (slug, name_tj, name_ru, name_en, commission_category, sort_order, is_active)
       VALUES ('root', 'Корень', 'Root', 'Root', 'otc', 0, true)
       ON CONFLICT (slug) DO UPDATE SET slug = excluded.slug RETURNING id`,
    )
    categoryId = category.rows[0]?.id ?? 0
    medicineId = randomUUID()
    await pool.query(
      `INSERT INTO medicines
         (id, trade_name, inn_name, category_id, dosage_form, dosage_form_class, dosage_strength,
          manufacturer_country, manufacturer_name, is_prescription_required, control_category,
          is_published, requires_cold_chain, is_globally_identifiable_by_barcode)
       VALUES ($1, 'Парацетамол B4', $2, $3, 'таблетки', 'tablet', '500 мг', 'Tajikistan', 'Test Pharma',
               false, 'none', true, false, false)`,
      [medicineId, `INN-${medicineId}`, categoryId],
    )
    customerId = await seedUser('customer')
    otherCustomerId = await seedUser('customer')

    ctx = await createTestApp()
    httpServer = ctx.httpServer
    jwtSigner = ctx.app.get<JwtSignerPort>(JWT_SIGNER)
  })

  afterAll(async () => {
    try {
      await ctx.close()
    } finally {
      await pool.query('DELETE FROM order_items WHERE order_id = ANY($1)', [createdOrderIds]).catch(() => undefined)
      await pool.query('DELETE FROM orders WHERE id = ANY($1)', [createdOrderIds]).catch(() => undefined)
      await pool.query('DELETE FROM pharmacy_inventory WHERE id = ANY($1)', [createdBatchIds]).catch(() => undefined)
      await pool.query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]).catch(() => undefined)
      await pool.query('DELETE FROM medicines WHERE id = $1', [medicineId]).catch(() => undefined)
      await pool.query('DELETE FROM pharmacies WHERE id = $1', [pharmacyId]).catch(() => undefined)
      await pool.query('DELETE FROM pharmacy_chains WHERE id = $1', [chainId]).catch(() => undefined)
      await pool.query('DELETE FROM tenants WHERE id = ANY($1)', [[TENANT_ID, OTHER_TENANT_ID]]).catch(() => undefined)
      await pool.end().catch(() => undefined)
    }
  })

  it('гость — 401 на списке и на детали', async () => {
    expect((await get('/api/v1/orders/mine')).status).toBe(401)
    expect((await get(`/api/v1/orders/mine/${randomUUID()}`)).status).toBe(401)
  })

  it('роль не customer — 403', async () => {
    const staff = await seedUser('pharmacist')
    expect((await get('/api/v1/orders/mine', token(staff, 'pharmacist'))).status).toBe(403)
  })

  it('список — только свои заказы, новые сверху, деньги в дирамах, маршрут mine не путается с :id', async () => {
    const older = await seedOrder({ customer: customerId, createdAt: '2026-01-01T10:00:00Z' })
    const newer = await seedOrder({ customer: customerId, createdAt: '2026-02-01T10:00:00Z' })
    await seedOrder({ customer: otherCustomerId })

    const res = await get('/api/v1/orders/mine', token(customerId))

    expect(res.status).toBe(200)
    const body = res.body as SuccessBody<readonly ListItemBody[]>
    expect(body.data.map((o) => o.id)).toEqual([newer, older])
    expect(body.data[0]).toMatchObject({ pharmacyName: 'Аптека B4', totalAmountDiram: 2550, itemsCount: 1, status: 'paid_escrow' })
    expect(body.meta?.pagination).toMatchObject({ hasMore: false, nextCursor: null })
  })

  it('пагинация курсором: две страницы без пересечений', async () => {
    const solo = await seedUser('customer')
    const ids = [
      await seedOrder({ customer: solo, createdAt: '2026-03-01T10:00:00Z' }),
      await seedOrder({ customer: solo, createdAt: '2026-03-02T10:00:00Z' }),
      await seedOrder({ customer: solo, createdAt: '2026-03-03T10:00:00Z' }),
    ]

    const first = await get('/api/v1/orders/mine?limit=2', token(solo))
    const firstBody = first.body as SuccessBody<readonly ListItemBody[]>
    expect(firstBody.data.map((o) => o.id)).toEqual([ids[2], ids[1]])
    expect(firstBody.meta?.pagination?.hasMore).toBe(true)

    const cursor = firstBody.meta?.pagination?.nextCursor ?? ''
    const second = await get(`/api/v1/orders/mine?limit=2&cursor=${cursor}`, token(solo))
    const secondBody = second.body as SuccessBody<readonly ListItemBody[]>
    expect(secondBody.data.map((o) => o.id)).toEqual([ids[0]])
    expect(secondBody.meta?.pagination?.hasMore).toBe(false)
  })

  it('битый курсор — 400', async () => {
    expect((await get('/api/v1/orders/mine?cursor=%25%25', token(customerId))).status).toBe(400)
  })

  it('деталь своего заказа: позиции, аптека, история и доступные действия', async () => {
    const orderId = await seedOrder({ customer: customerId, status: 'paid_escrow' })

    const res = await get(`/api/v1/orders/mine/${orderId}`, token(customerId))

    expect(res.status).toBe(200)
    const data = (res.body as SuccessBody<DetailBody>).data
    expect(data).toMatchObject({ id: orderId, totalAmountDiram: 2550, deliveryFeeDiram: 500 })
    expect(data.items).toEqual([expect.objectContaining({ medicineName: 'Парацетамол B4', unitPriceDiram: 1025, quantity: 2 })])
    expect(data.pharmacy).toMatchObject({ name: 'Аптека B4', address: 'Dushanbe, Somoni 5' })
    expect(data.statusHistory.map((e) => e.status)).toEqual(['pending_payment', 'paid_escrow'])
    expect(data.actions).toEqual({ canCancel: true, canRequestReturn: false })
  })

  it('доставленный заказ в окне спора — можно запросить возврат, нельзя отменить', async () => {
    const orderId = await seedOrder({ customer: customerId, status: 'delivered', deliveredAt: new Date().toISOString() })

    const res = await get(`/api/v1/orders/mine/${orderId}`, token(customerId))

    expect((res.body as SuccessBody<DetailBody>).data.actions).toEqual({ canCancel: false, canRequestReturn: true })
  })

  it('чужой заказ другого покупателя — 404', async () => {
    const orderId = await seedOrder({ customer: otherCustomerId })
    const res = await get(`/api/v1/orders/mine/${orderId}`, token(customerId))
    expect(res.status).toBe(404)
    expect((res.body as ErrorBody).error.code).toBe('NOT_FOUND')
  })

  it('заказ другого тенанта — 404, в списке не виден', async () => {
    const orderId = await seedOrder({ customer: customerId })
    const foreign = token(customerId, 'customer', OTHER_TENANT_ID)

    expect((await get(`/api/v1/orders/mine/${orderId}`, foreign)).status).toBe(404)
    const list = await get('/api/v1/orders/mine', foreign)
    expect((list.body as SuccessBody<readonly ListItemBody[]>).data).toEqual([])
  })

  it('несуществующий id — 404, не-UUID — 400', async () => {
    expect((await get(`/api/v1/orders/mine/${randomUUID()}`, token(customerId))).status).toBe(404)
    expect((await get('/api/v1/orders/mine/not-a-uuid', token(customerId))).status).toBe(400)
  })
})
