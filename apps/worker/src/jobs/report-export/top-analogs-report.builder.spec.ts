import { describe, expect, it, vi } from 'vitest'
import type { Pool } from 'pg'
import { TopAnalogsReportBuilder } from './top-analogs-report.builder.js'
import { InvalidReportParamsError } from './report-period.util.js'

function harness(rows: readonly Record<string, unknown>[]) {
  const query = vi.fn().mockResolvedValue({ rows })
  return { query, builder: new TopAnalogsReportBuilder({ query } as unknown as Pool) }
}

describe('TopAnalogsReportBuilder', () => {
  it('маппит строки: имя, округлённая экономия, конверсия; параметры SQL — tenant и границы периода', async () => {
    const { builder, query } = harness([
      { medicine_id: 'm1', medicine_name: 'Аспирин', avg_savings_diram: '150.4', times_shown: '4', converted_count: '1' },
      { medicine_id: 'm2', medicine_name: null, avg_savings_diram: '10', times_shown: '2', converted_count: '0' },
    ])

    const dataset = await builder.build({ tenantId: 't1', period: '2026-09' })

    expect(dataset.rows).toEqual([
      { medicineName: 'Аспирин', avgSavingsDiram: 150, timesShown: 4, conversionToOrder: 0.25 },
      { medicineName: 'm2', avgSavingsDiram: 10, timesShown: 2, conversionToOrder: 0 },
    ])
    expect(dataset.columns.map((c) => c.key)).toEqual(['medicineName', 'avgSavingsDiram', 'timesShown', 'conversionToOrder'])
    expect(query.mock.calls[0]?.[1]).toEqual(['t1', new Date('2026-09-01T00:00:00Z'), new Date('2026-10-01T00:00:00Z'), 100])
  })

  it('пустая выборка → пустой датасет', async () => {
    const { builder } = harness([])
    expect((await builder.build({ tenantId: 't1', period: '2026-W10' })).rows).toEqual([])
  })

  it('без tenantId/с плохим period → InvalidReportParamsError, запрос не выполняется', async () => {
    const { builder, query } = harness([])
    await expect(builder.build({ period: '2026-09' })).rejects.toThrow(InvalidReportParamsError)
    await expect(builder.build({ tenantId: 't1', period: 'x' })).rejects.toThrow(InvalidReportParamsError)
    expect(query).not.toHaveBeenCalled()
  })
})
