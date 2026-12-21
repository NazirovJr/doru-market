/**
 * Минимальный читатель `.xlsx` для e2e (первый лист → строки текстовых ячеек) без новых зависимостей:
 * xlsx — zip из XML, `node:zlib` распаковывает записи, shared strings и ячейки разбираются регулярками.
 * Нужен, чтобы в CUJ-6 проверить содержимое скачанного отчёта об ошибках импорта (точную строку-нарушитель).
 * Покрывает то, что пишут exceljs и Excel: `t="s"` (shared strings), `t="inlineStr"`, числа; формулы/даты не поддерживает.
 */
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const EOCD_MIN_SIZE = 22
const CENTRAL_HEADER_SIZE = 46
const LOCAL_HEADER_SIZE = 30
const METHOD_STORED = 0
const METHOD_DEFLATE = 8
const FIRST_SHEET_PATH = 'xl/worksheets/sheet1.xml'
const SHARED_STRINGS_PATH = 'xl/sharedStrings.xml'
const ALPHABET_SIZE = 26
const CHAR_CODE_A = 'A'.charCodeAt(0)

function readZipEntries(zip: Buffer): ReadonlyMap<string, Buffer> {
  let eocd = zip.length - EOCD_MIN_SIZE
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== EOCD_SIGNATURE) eocd -= 1
  if (eocd < 0) throw new Error('не zip-архив: нет записи EOCD')
  const entryCount = zip.readUInt16LE(eocd + 10)
  let offset = zip.readUInt32LE(eocd + 16)
  const entries = new Map<string, Buffer>()
  for (let index = 0; index < entryCount; index += 1) {
    if (zip.readUInt32LE(offset) !== CENTRAL_SIGNATURE) throw new Error('повреждён центральный каталог zip')
    const method = zip.readUInt16LE(offset + 10)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const localOffset = zip.readUInt32LE(offset + 42)
    const name = zip.toString('utf8', offset + CENTRAL_HEADER_SIZE, offset + CENTRAL_HEADER_SIZE + nameLength)
    if (zip.readUInt32LE(localOffset) !== LOCAL_SIGNATURE)
      throw new Error('повреждён локальный заголовок zip')
    const dataStart =
      localOffset +
      LOCAL_HEADER_SIZE +
      zip.readUInt16LE(localOffset + 26) +
      zip.readUInt16LE(localOffset + 28)
    const raw = zip.subarray(dataStart, dataStart + compressedSize)
    if (method === METHOD_STORED) entries.set(name, raw)
    else if (method === METHOD_DEFLATE) entries.set(name, inflateRawSync(raw))
    offset += CENTRAL_HEADER_SIZE + nameLength + extraLength + commentLength
  }
  return entries
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&')
}

function textOfRuns(xml: string): string {
  return Array.from(xml.matchAll(/<t[^>]*>([^<]*)<\/t>|<t[^>]*\/>/gu), (match) =>
    decodeXml(match[1] ?? ''),
  ).join('')
}

function parseSharedStrings(xml: string): readonly string[] {
  return Array.from(xml.matchAll(/<si>([\s\S]*?)<\/si>/gu), (match) => textOfRuns(match[1] ?? ''))
}

function columnIndexOf(cellRef: string): number {
  const letters = /^[A-Z]+/u.exec(cellRef)?.[0] ?? ''
  return (
    Array.from(letters).reduce((acc, ch) => acc * ALPHABET_SIZE + (ch.charCodeAt(0) - CHAR_CODE_A + 1), 0) - 1
  )
}

function cellText(attrs: string, body: string, shared: readonly string[]): string {
  const type = /\bt="([^"]+)"/u.exec(attrs)?.[1]
  if (type === 'inlineStr') return textOfRuns(body)
  const value = /<v>([^<]*)<\/v>/u.exec(body)?.[1] ?? ''
  return type === 's' ? (shared[Number(value)] ?? '') : decodeXml(value)
}

/** Строки первого листа; пустые ячейки — `''`, ряд выровнен по номеру колонки. */
export function parseXlsxRows(xlsx: Buffer): readonly (readonly string[])[] {
  const entries = readZipEntries(xlsx)
  const sheet = entries.get(FIRST_SHEET_PATH)
  if (sheet === undefined) throw new Error(`в xlsx нет ${FIRST_SHEET_PATH}`)
  const shared = parseSharedStrings(entries.get(SHARED_STRINGS_PATH)?.toString('utf8') ?? '')
  return Array.from(sheet.toString('utf8').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu), (rowMatch) => {
    const cells: string[] = []
    for (const cell of (rowMatch[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu)) {
      const ref = /\br="([A-Z]+\d+)"/u.exec(cell[1] ?? '')?.[1] ?? ''
      cells[columnIndexOf(ref)] = cellText(cell[1] ?? '', cell[2] ?? '', shared)
    }
    return Array.from(cells, (value) => value)
  })
}

export function readXlsxRows(path: string): readonly (readonly string[])[] {
  return parseXlsxRows(readFileSync(path))
}
