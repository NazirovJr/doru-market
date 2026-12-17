import { describe, expect, it } from 'vitest'
import { InvalidReportParamsError, parseReportPeriod, requireTenantId } from './report-period.util.js'

describe('parseReportPeriod', () => {
  it('месяц → [1-е число, 1-е следующего)', () => {
    expect(parseReportPeriod('2026-12')).toEqual({ start: new Date('2026-12-01T00:00:00Z'), end: new Date('2027-01-01T00:00:00Z') })
  })

  it('ISO-неделя → понедельник + 7 дней', () => {
    expect(parseReportPeriod('2026-W01')).toEqual({ start: new Date('2025-12-29T00:00:00Z'), end: new Date('2026-01-05T00:00:00Z') })
  })

  it.each(['2026-13', '2026-W54', '2026-00', 'abc', 42, undefined])('некорректный period %s → InvalidReportParamsError', (value) => {
    expect(() => parseReportPeriod(value)).toThrow(InvalidReportParamsError)
  })
})

describe('requireTenantId', () => {
  it('пустой/нестроковый tenantId → ошибка', () => {
    expect(() => requireTenantId('')).toThrow(InvalidReportParamsError)
    expect(() => requireTenantId(undefined)).toThrow(InvalidReportParamsError)
    expect(requireTenantId('t1')).toBe('t1')
  })
})
