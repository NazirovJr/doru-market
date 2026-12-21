/**
 * Самопроверка `readXlsxRows` (CUJ-6) — Vitest, БЕЗ Playwright: читаем закоммиченную xlsx-фикстуру.
 */
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseXlsxRows, readXlsxRows } from './read-xlsx-rows.js'

const FIXTURE = fileURLToPath(
  new URL('../../fixtures/inventory/import-with-ambiguous-date.xlsx', import.meta.url),
)
const HEADER_COLUMNS = 10
const EXPIRY_COLUMN = 9

describe('readXlsxRows', () => {
  it('возвращает заголовок и строки данных первого листа, пустые ячейки — пустой строкой', () => {
    const rows = readXlsxRows(FIXTURE)

    expect(rows).toHaveLength(4)
    expect(rows[0]).toHaveLength(HEADER_COLUMNS)
    expect(rows[0]?.[EXPIRY_COLUMN]).toBe('Срок годности')
    expect(rows[1]?.[0]).toBe('')
    expect(rows[2]).toContain('E2E-DTJ418-SKU-102')
    expect(rows[2]?.[EXPIRY_COLUMN]).toBe('2027-10-10')
  })

  it('бросает понятную ошибку на не-zip данных', () => {
    expect(() => parseXlsxRows(Buffer.from('это не xlsx, просто достаточно длинный текст'))).toThrow(/zip/u)
  })
})
