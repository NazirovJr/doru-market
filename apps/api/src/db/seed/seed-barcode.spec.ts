import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Barcode } from '@dorutj/domain-kernel'
import { deriveSeedBarcode } from './seed-barcode.js'

interface SeedKey {
  readonly tradeName: string
  readonly dosageStrength: string
  readonly manufacturerName: string
}

describe('deriveSeedBarcode', () => {
  it('детерминирован и даёт валидный глобальный EAN-13', () => {
    const code = deriveSeedBarcode('Парацетамол 500 мг', '500 мг', 'Дармонд')
    expect(code).toBe(deriveSeedBarcode('Парацетамол 500 мг', '500 мг', 'Дармонд'))
    expect(Barcode.parse(code).isGloballyIdentifiable()).toBe(true)
  })

  it('уникален для всех логических ключей сида каталога (ux_medicines_barcode)', () => {
    const medicines = JSON.parse(
      readFileSync(new URL('./data/medicines.seed.json', import.meta.url), 'utf-8'),
    ) as SeedKey[]
    const byKey = new Map(
      medicines.map((m) => [`${m.tradeName}|${m.dosageStrength}|${m.manufacturerName}`, m]),
    )
    const codes = [...byKey.values()].map((m) =>
      deriveSeedBarcode(m.tradeName, m.dosageStrength, m.manufacturerName),
    )
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes.every((c) => Barcode.parse(c).isGloballyIdentifiable())).toBe(true)
  })
})
