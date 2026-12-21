import { describe, expect, it } from 'vitest'
import { buildReportExportObjectKey, isSyncExportPeriod, renderCsvRows } from './report-export.js'

describe('isSyncExportPeriod', () => {
  it('31 день — синхронная ветка', () => {
    expect(isSyncExportPeriod(31)).toBe(true)
  })

  it('32 дня — асинхронная ветка', () => {
    expect(isSyncExportPeriod(32)).toBe(false)
  })
})

describe('buildReportExportObjectKey', () => {
  it('детерминированный ключ от exportJobId + format', () => {
    expect(buildReportExportObjectKey('job-1', 'csv')).toBe('report-exports/job-1.csv')
    expect(buildReportExportObjectKey('job-1', 'xlsx')).toBe('report-exports/job-1.xlsx')
  })
})

describe('renderCsvRows', () => {
  it('простые значения — без экранирования', () => {
    const csv = renderCsvRows(
      [{ a: 'x', b: 1 }],
      [
        { key: 'a', header: 'A' },
        { key: 'b', header: 'B' },
      ],
    )
    expect(csv).toBe('A,B\r\nx,1')
  })

  it('значение с запятой — оборачивается в кавычки', () => {
    const csv = renderCsvRows([{ a: 'x,y' }], [{ key: 'a', header: 'A' }])
    expect(csv).toBe('A\r\n"x,y"')
  })

  it('значение с кавычкой — кавычка удваивается', () => {
    const csv = renderCsvRows([{ a: 'x"y' }], [{ key: 'a', header: 'A' }])
    expect(csv).toBe('A\r\n"x""y"')
  })

  it.each([
    ['=HYPERLINK("http://evil.example";"x")', `"'=HYPERLINK(""http://evil.example"";""x"")"`],
    ['=1+1', "'=1+1"],
    ['+1-1', "'+1-1"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\t=1', "'\t=1"],
    ['\r=1', `"'\r=1"`],
  ])('формула %j выводится как текст', (value, expected) => {
    expect(renderCsvRows([{ a: value }], [{ key: 'a', header: 'A' }])).toBe(`A\r\n${expected}`)
  })

  it('формула в заголовке колонки тоже нейтрализуется', () => {
    expect(renderCsvRows([], [{ key: 'a', header: '=1+1' }])).toBe("'=1+1")
  })

  it.each([-5, '-5', '-12.50', '+992900000001', 'a=b'])('обычное значение %j не меняется', (value) => {
    expect(renderCsvRows([{ a: value }], [{ key: 'a', header: 'A' }])).toBe(`A\r\n${String(value)}`)
  })

  it('null/undefined — пустая строка', () => {
    const csv = renderCsvRows(
      [{ a: null, b: undefined }],
      [
        { key: 'a', header: 'A' },
        { key: 'b', header: 'B' },
      ],
    )
    expect(csv).toBe('A,B\r\n,')
  })

  it('пустой массив строк — только заголовок', () => {
    expect(renderCsvRows([], [{ key: 'a', header: 'A' }])).toBe('A')
  })
})
