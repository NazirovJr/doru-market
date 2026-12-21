import { describe, expect, it, vi } from 'vitest'
import type { Pool } from 'pg'
import { OnboardingFunnelReportBuilder } from './onboarding-funnel-report.builder.js'
import { InvalidReportParamsError } from './report-period.util.js'

function harness(rows: readonly Record<string, unknown>[]) {
  const query = vi.fn().mockResolvedValue({ rows })
  return { query, builder: new OnboardingFunnelReportBuilder({ query } as unknown as Pool) }
}

describe('OnboardingFunnelReportBuilder', () => {
  it('маппит решения в числа и отдаёт три колонки', async () => {
    const { builder, query } = harness([
      { decision: 'approved', avg_hours: '12.5', cnt: '3' },
      { decision: 'rejected', avg_hours: '30', cnt: '1' },
    ])

    const dataset = await builder.build({ tenantId: 't1', period: '2026-W05' })

    expect(dataset.rows).toEqual([
      { decision: 'approved', averageDurationHours: 12.5, count: 3 },
      { decision: 'rejected', averageDurationHours: 30, count: 1 },
    ])
    expect(dataset.columns.map((c) => c.key)).toEqual(['decision', 'averageDurationHours', 'count'])
    const [, sqlParams] = query.mock.calls[0] as [string, unknown[]]
    expect(sqlParams[0]).toBe('t1')
  })

  it('пустой период → пустой датасет; плохие params → InvalidReportParamsError', async () => {
    const { builder } = harness([])
    expect((await builder.build({ tenantId: 't1', period: '2026-09' })).rows).toEqual([])
    await expect(builder.build({ tenantId: 't1' })).rejects.toThrow(InvalidReportParamsError)
  })
})
