import { describe, expect, it, vi } from 'vitest'
import type { CatalogFacade as CatalogModuleFacade } from '@/modules/catalog/index.js'
import { CatalogFacadeAdapter } from './catalog-facade.adapter.js'

function makeCatalog(): {
  facade: CatalogModuleFacade
  barcodes: ReturnType<typeof vi.fn>
  fuzzy: ReturnType<typeof vi.fn>
} {
  const barcodes = vi.fn()
  const fuzzy = vi.fn()
  const facade = {
    findMedicineIdsByBarcodes: barcodes,
    findFuzzyCandidates: fuzzy,
  } as unknown as CatalogModuleFacade
  return { facade, barcodes, fuzzy }
}

describe('inventory CatalogFacadeAdapter', () => {
  it('findMedicineIdsByBarcodes делегирует фасаду каталога одним вызовом', async () => {
    const { facade, barcodes } = makeCatalog()
    const result = new Map([['4600000000001', 'med-1']])
    barcodes.mockResolvedValue(result)
    const adapter = new CatalogFacadeAdapter(facade)
    await expect(adapter.findMedicineIdsByBarcodes(['4600000000001', '4600000000002'])).resolves.toBe(result)
    expect(barcodes).toHaveBeenCalledTimes(1)
    expect(barcodes).toHaveBeenCalledWith(['4600000000001', '4600000000002'])
  })

  it('findFuzzyCandidates передаёт только название и производителя (одним вызовом) и возвращает результат каталога', async () => {
    const { facade, fuzzy } = makeCatalog()
    const result = new Map([[0, [{ medicineId: 'm', combinedScore: 0.9, dosageStrength: '500 mg' }]]])
    fuzzy.mockResolvedValue(result)
    const adapter = new CatalogFacadeAdapter(facade)
    const out = await adapter.findFuzzyCandidates([
      {
        rawTradeName: 'Парацетамол',
        rawDosageForm: 'tab',
        rawManufacturerName: 'Фарм',
        rawDosageStrength: '500 mg',
      },
      { rawTradeName: 'Анальгин' },
    ])
    expect(out).toBe(result)
    expect(fuzzy).toHaveBeenCalledTimes(1)
    expect(fuzzy).toHaveBeenCalledWith([
      { rawTradeName: 'Парацетамол', rawManufacturerName: 'Фарм' },
      { rawTradeName: 'Анальгин', rawManufacturerName: null },
    ])
  })

  it('пустой вход не ходит в каталог', async () => {
    const { facade, fuzzy } = makeCatalog()
    const adapter = new CatalogFacadeAdapter(facade)
    expect((await adapter.findFuzzyCandidates([])).size).toBe(0)
    expect(fuzzy).not.toHaveBeenCalled()
  })
})
