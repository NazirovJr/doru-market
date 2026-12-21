import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { buildZip } from './__tests__/build-zip.js'
import { checkXlsxArchive } from './xlsx-archive-limits.js'

const LIMITS = { maxUnpackedBytes: 10_000, maxElements: 100 }
const FAKE_DECLARED_SIZE = 10
const METHOD_STORED = 0
const METHOD_BZIP2 = 12
const FLAG_ENCRYPTED = 1

describe('checkXlsxArchive', () => {
  it('пропускает книгу, созданную ExcelJS', async () => {
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('Остатки').addRow(['a', 'b'])
    const file = Buffer.from(await workbook.xlsx.writeBuffer())
    expect(await checkXlsxArchive(file, { maxUnpackedBytes: 1_000_000, maxElements: 10_000 })).toBe('ok')
  })

  it('считает реально распакованные байты, а не заявленный размер', async () => {
    const file = buildZip([
      { name: 'a.xml', content: ' '.repeat(LIMITS.maxUnpackedBytes + 1), declaredSize: FAKE_DECLARED_SIZE },
    ])
    expect(await checkXlsxArchive(file, LIMITS)).toBe('too_large')
  })

  it('потолок размера общий на все записи, в том числе без сжатия', async () => {
    const half = ' '.repeat(LIMITS.maxUnpackedBytes / 2)
    expect(
      await checkXlsxArchive(
        buildZip([
          { name: 'a', content: half },
          { name: 'b', content: half },
        ]),
        LIMITS,
      ),
    ).toBe('ok')
    const file = buildZip([
      { name: 'a', content: half },
      { name: 'b', content: `${half} `, method: METHOD_STORED },
    ])
    expect(await checkXlsxArchive(file, LIMITS)).toBe('too_large')
  })

  it('ограничивает число элементов; закрывающие теги, комментарии и заголовок XML не считаются', async () => {
    const withElements = (count: number): Buffer =>
      buildZip([{ name: 'a.xml', content: `<?xml version="1.0"?><!-- c -->${'<c></c>'.repeat(count)}` }])
    expect(await checkXlsxArchive(withElements(LIMITS.maxElements), LIMITS)).toBe('ok')
    expect(await checkXlsxArchive(withElements(LIMITS.maxElements + 1), LIMITS)).toBe('too_large')
  })

  const valid = buildZip([{ name: 'a.xml', content: '<a/>' }])
  it.each([
    ['не архив', Buffer.from('PK, но не архив')],
    ['обрезанный архив', valid.subarray(0, valid.length - 1)],
    ['данные перед архивом', Buffer.concat([Buffer.from('PKxx'), valid])],
    ['зашифрованная запись', buildZip([{ name: 'a', content: 'a', flags: FLAG_ENCRYPTED }])],
    ['неизвестный метод сжатия', buildZip([{ name: 'a', content: 'a', method: METHOD_BZIP2 }])],
  ])('%s — malformed', async (_name, file) => {
    expect(await checkXlsxArchive(file, LIMITS)).toBe('malformed')
  })

  it('испорченные сжатые данные — malformed', async () => {
    const file = Buffer.from(valid)
    file.fill(0xff, 35, 39)
    expect(await checkXlsxArchive(file, LIMITS)).toBe('malformed')
  })
})
