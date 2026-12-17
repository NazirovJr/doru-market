import { describe, expect, it, vi } from 'vitest'
import type { DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { CatalogMatchingRepositoryAdapter } from './catalog-matching.repository.adapter.js'

function makeAdapter(rows: unknown): {
  adapter: CatalogMatchingRepositoryAdapter
  execute: ReturnType<typeof vi.fn>
} {
  const execute = vi.fn().mockResolvedValue(rows)
  const orderBy = vi.fn().mockResolvedValue(rows)
  const where = vi.fn().mockReturnValue({ orderBy })
  const select = vi.fn().mockReturnValue({ from: vi.fn().mockReturnValue({ where }) })
  const adapter = new CatalogMatchingRepositoryAdapter({ execute, select } as unknown as DrizzleDb)
  return { adapter, execute }
}

describe('CatalogMatchingRepositoryAdapter', () => {
  it('findMedicineIdsByBarcodes: один запрос, дубль штрихкода — первый id, NULL игнорируется', async () => {
    const { adapter } = makeAdapter([
      { id: 'a', barcode: '111' },
      { id: 'b', barcode: '111' },
      { id: 'c', barcode: null },
      { id: 'd', barcode: '222' },
    ])
    const out = await adapter.findMedicineIdsByBarcodes(['111', '222', '111'])
    expect([...out]).toEqual([
      ['111', 'a'],
      ['222', 'd'],
    ])
  })

  it('findMedicineIdsByBarcodes: пустой вход — без запроса', async () => {
    const { adapter } = makeAdapter([])
    expect((await adapter.findMedicineIdsByBarcodes([])).size).toBe(0)
  })

  it('findFuzzyCandidates: один execute, индексы мапятся на позиции входа, пустые названия пропускаются', async () => {
    const { adapter, execute } = makeAdapter({
      rows: [
        { idx: '1', id: 'm1', dosage_strength: '500 mg', score: 1.2 },
        { idx: '1', id: 'm2', dosage_strength: '250 mg', score: 0.6 },
        { idx: '2', id: 'm3', dosage_strength: '10 mg', score: 0.9 },
      ],
    })
    const out = await adapter.findFuzzyCandidates([
      { rawTradeName: 'Парацетамол', rawManufacturerName: 'Фарм' },
      { rawTradeName: '   ' },
      { rawTradeName: 'Анальгин' },
    ])
    expect(execute).toHaveBeenCalledTimes(1)
    expect(out.get(0)).toEqual([
      { medicineId: 'm1', combinedScore: 1.2, dosageStrength: '500 mg' },
      { medicineId: 'm2', combinedScore: 0.6, dosageStrength: '250 mg' },
    ])
    expect(out.has(1)).toBe(false)
    expect(out.get(2)).toEqual([{ medicineId: 'm3', combinedScore: 0.9, dosageStrength: '10 mg' }])
  })

  it('findFuzzyCandidates: все названия пустые — без запроса', async () => {
    const { adapter, execute } = makeAdapter([])
    expect((await adapter.findFuzzyCandidates([{ rawTradeName: '' }])).size).toBe(0)
    expect(execute).not.toHaveBeenCalled()
  })
})
