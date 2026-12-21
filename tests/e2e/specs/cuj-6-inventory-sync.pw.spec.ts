// CUJ-6' — 1С/Excel-синхронизация остатков (DTJ-418). Пропуск без стенда — как в
// smoke/web-opens.pw.spec.ts. Расхождения с текстом тикета (детали — отчёт сдачи): реальный
// маршрут /inventory, не /admin/inventory; сетевой pharmacy_admin (pharmacyId в токене нет) выбирает аптеку
// в общем пикере над вкладками (DTJ-441); батчи Excel-импорта обрабатывает apps/worker через process-эндпоинт API.
import { test, expect, type Page } from '@playwright/test'
import { SEED_USERS } from '@dorutj/testing-kit'
import { runAxeCheck } from '../helpers/axe-check.js'
import { loginPharmacyViaUi } from '../helpers/cuj6-login-pharmacy-ui.js'
import { readXlsxRows } from '../helpers/read-xlsx-rows.js'

const pharmacyUrl = process.env.E2E_PHARMACY_URL
const webUrl = process.env.E2E_WEB_URL
const IMPORT_TIMEOUT_MS = 60_000
/** `SEARCH_RESULTS_CACHE_TTL_SECONDS` в apps/api (SRS-CAT-058). */
const SEARCH_CACHE_TTL_MS = 30_000
const SEARCH_CACHE_MARGIN_MS = 10_000
const SEARCH_RENDER_TIMEOUT_MS = 5_000
const EXTRA_STEPS_MS = 30_000
const PHARMACY_ADMIN_PHONE = SEED_USERS.pharmacyAdminExcel.phone

async function openBulkEditTab(page: Page): Promise<void> {
  await loginPharmacyViaUi(page, pharmacyUrl!, PHARMACY_ADMIN_PHONE)
  // Шапка: [order-queue, inventory, sync-history, returns] — вторая вкладка.
  await page.locator('[role="tab"]').nth(1).click()
  await expect(page.locator('[data-testid="inventory-page"]')).toBeVisible()
  // InventoryPage: своя пара вкладок (point_edit, bulk_edit) — вторая.
  await page.locator('[data-testid="inventory-page"] [role="tab"]').nth(1).click()
  // Панель вкладки (dropzone) рендерится только после выбора аптеки сети в общем пикере.
  await selectChainPharmacy(page)
  await expect(page.locator('[data-testid="excel-import-dropzone"]')).toBeVisible()
}

// Сетевой pharmacy_admin (pharmacyId в токене нет) обязан выбрать аптеку сети — иначе кнопка загрузки неактивна.
async function selectedPharmacyName(page: Page): Promise<string> {
  const name = (
    await page.locator('[data-testid="inventory-pharmacy-picker"]').getByRole('combobox').innerText()
  ).trim()
  expect(name, 'в пикере должна быть выбрана аптека').not.toBe('')
  return name
}

async function selectChainPharmacy(page: Page): Promise<void> {
  // Выбор аптеки сети общий для вкладок страницы остатков (над вкладками, не внутри dropzone).
  const picker = page.locator('[data-testid="inventory-pharmacy-picker"]')
  await picker.getByRole('combobox').click()
  await page.getByRole('option').first().click()
}

test.describe("CUJ-6': 1С/Excel-синхронизация остатков (SRS-INV-012/013/014, pharmacy_admin)", () => {
  test.skip(
    pharmacyUrl === undefined,
    'запускается только с E2E_PHARMACY_URL=<адрес поднятого apps/pharmacy>',
  )

  test('CUJ-6: excel import template download works', async ({ page }) => {
    await openBulkEditTab(page)

    const downloadPromise = page.waitForEvent('download')
    await page.locator('[data-testid="excel-import-download-template"]').click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('doru-tj-inventory-template.xlsx')
    expect(await download.path(), 'скачанный файл должен реально сохраниться на диск').not.toBeNull()

    await runAxeCheck(page)
  })

  test('CUJ-6: valid import makes item searchable and cache-invalidated', async ({ page }) => {
    test.setTimeout(IMPORT_TIMEOUT_MS + SEARCH_CACHE_TTL_MS + SEARCH_CACHE_MARGIN_MS + EXTRA_STEPS_MS)
    await openBulkEditTab(page)
    const pharmacyName = await selectedPharmacyName(page)

    await page
      .locator('[data-testid="dorutj-file-dropzone-input"]')
      .setInputFiles('../fixtures/inventory/valid-import-template.xlsx')
    await page.locator('input[name="excel-import-mode"][value="append_update"]').check()
    await page.locator('[data-testid="excel-import-upload-button"]').click()

    await expect(page.locator('[data-testid="excel-import-accepted-summary"]')).toBeVisible()
    // Батч обрабатывает apps/worker (POST /internal/inventory/sync-batches/:id/process) — ждём терминального статуса.
    await expect(page.locator('[data-testid="import-progress-complete"]')).toBeVisible({
      timeout: IMPORT_TIMEOUT_MS,
    })

    // Строка файла (штрихкод 4870000000017 → «Парацетамол 500 мг») попала в остатки выбранной аптеки.
    const importedRow = page
      .locator('[data-testid="bulk-grid-row"]')
      .filter({ hasText: 'Парацетамол 500 мг' })
      .filter({ has: page.locator('input[value="B-2026-01"]') })
    await expect(importedRow.locator('input[value="5.00"]')).toHaveCount(1)
    await expect(importedRow.locator('input[value="100"]')).toHaveCount(1)

    // Покупатель видит новую цену. Выдача поиска кэшируется на 30 с и обновляется только по истечении TTL
    // (SRS-CAT-058), поэтому страница перезагружается, пока закэшированный ранее ответ не устареет.
    const web = await page.context().newPage()
    const offer = web
      .locator('[data-testid="search-result-card"]')
      .filter({ hasText: pharmacyName })
      .filter({ hasText: '5.00' })
      .first()
    await expect(async () => {
      await web.goto(`${webUrl ?? ''}/search?text=${encodeURIComponent('Парацетамол 500 мг')}`)
      await expect(offer).toBeVisible({ timeout: SEARCH_RENDER_TIMEOUT_MS })
    }).toPass({ timeout: SEARCH_CACHE_TTL_MS + SEARCH_CACHE_MARGIN_MS })
  })

  test('CUJ-6: partial success import reports exact failing row', async ({ page }) => {
    await openBulkEditTab(page)

    await page
      .locator('[data-testid="dorutj-file-dropzone-input"]')
      .setInputFiles('../fixtures/inventory/import-with-ambiguous-date.xlsx')
    await page.locator('input[name="excel-import-mode"][value="append_update"]').check()
    await page.locator('[data-testid="excel-import-upload-button"]').click()

    await expect(page.locator('[data-testid="excel-import-accepted-summary"]')).toBeVisible()
    await expect(page.locator('[data-testid="import-progress-complete"]')).toBeVisible({
      timeout: IMPORT_TIMEOUT_MS,
    })

    const downloadPromise = page.waitForEvent('download')
    await page.locator('[data-testid="import-download-error-report"]').click()
    const reportPath = await (await downloadPromise).path()
    expect(reportPath).not.toBeNull()

    // В отчёте ровно одна строка-нарушитель — 2-я строка данных с ISO-датой — и причина ошибки.
    const [header, ...failedRows] = readXlsxRows(reportPath)
    expect(header?.at(-1)).toBe('Причина ошибки')
    expect(failedRows).toHaveLength(1)
    expect(failedRows[0]?.[1]).toBe('E2E-DTJ418-SKU-102')
    expect(failedRows[0]?.[9]).toBe('2027-10-10')
    expect(failedRows[0]?.at(-1)).toMatch(/date/iu)
  })

  test('CUJ-6: stale inventory item shows staleness badge past SLA', () => {
    test.skip(
      true,
      'FixedClockAdapter не привязан к E2E (SystemClockAdapter в DI), SQL-правка pharmacy_inventory ' +
        'запрещена (второй источник данных), а без воркера импортированная позиция не попадает в pharmacy_inventory',
    )
  })
})
