import { describe, expect, it } from 'vitest'
import { formatIsoDate, formatIsoDateOrDash, formatIsoDateTime, formatSomoni } from './format'

describe('format', () => {
  it('дата — ДД.ММ.ГГГГ независимо от локали браузера', () => {
    expect(formatIsoDate('2026-03-07T10:00:00')).toBe('07.03.2026')
  })

  it('дата со временем — 24-часовой формат', () => {
    expect(formatIsoDateTime('2026-03-07T09:05:00')).toBe('07.03.2026 09:05')
  })

  it('пустая дата — прочерк', () => {
    expect(formatIsoDateOrDash(null)).toBe('—')
  })

  it('сумма — из дирамов в сомони', () => {
    expect(formatSomoni(12550)).toMatch(/125[,.]5/)
  })
})
