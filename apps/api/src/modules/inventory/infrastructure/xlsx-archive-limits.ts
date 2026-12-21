/**
 * Проверка `.xlsx` до загрузки в ExcelJS. ExcelJS распаковывает весь архив в память и строит объект на каждый тег,
 * поэтому файл в 1 МБ может занять гигабайты. Здесь архив распаковывается по одной записи с жёстким потолком размера
 * и числа XML-элементов. Размерам, заявленным в самом архиве, не верим: считаются реально распакованные байты.
 *
 * Чтение каталога повторяет JSZip (последняя запись EOCD, данные после локального заголовка), чтобы проверялись те же
 * байты, которые потом прочитает ExcelJS. Архивы с ZIP64, шифрованием и данными перед архивом отклоняются:
 * Excel таких файлов этого размера не создаёт.
 */
import { promisify } from 'node:util'
import { inflateRaw } from 'node:zlib'

const inflateRawAsync = promisify(inflateRaw)

const EOCD_SIGNATURE = Buffer.from('PK\u0005\u0006', 'latin1')
const EOCD_SIZE = 22
const EOCD_DIRECTORY_SIZE_OFFSET = 12
const EOCD_DIRECTORY_START_OFFSET = 16
const DIRECTORY_SIGNATURE = 0x02014b50
const DIRECTORY_HEADER_SIZE = 46
const DIRECTORY_FLAGS_OFFSET = 8
const DIRECTORY_METHOD_OFFSET = 10
const DIRECTORY_PACKED_SIZE_OFFSET = 20
const DIRECTORY_NAME_LENGTH_OFFSET = 28
const DIRECTORY_EXTRA_LENGTH_OFFSET = 30
const DIRECTORY_COMMENT_LENGTH_OFFSET = 32
const DIRECTORY_LOCAL_OFFSET = 42
const LOCAL_SIGNATURE = 0x04034b50
const LOCAL_HEADER_SIZE = 30
const LOCAL_NAME_LENGTH_OFFSET = 26
const LOCAL_EXTRA_LENGTH_OFFSET = 28
const METHOD_STORED = 0
const METHOD_DEFLATED = 8
const ENCRYPTED_FLAG = 1

const TAG_OPEN = 0x3c // '<'
const NOT_ELEMENT_START: ReadonlySet<number> = new Set(Buffer.from('/?!')) // закрывающий тег, <?xml ?>, комментарий

export interface XlsxArchiveLimits {
  readonly maxUnpackedBytes: number
  readonly maxElements: number
}

export type XlsxArchiveCheck = 'ok' | 'malformed' | 'too_large'

interface ArchiveEntry {
  readonly method: number
  readonly packed: Buffer
}

class MalformedArchiveError extends Error {}

export async function checkXlsxArchive(file: Buffer, limits: XlsxArchiveLimits): Promise<XlsxArchiveCheck> {
  let bytesLeft = limits.maxUnpackedBytes
  let elementsLeft = limits.maxElements
  try {
    for (const entry of readEntries(file)) {
      // eslint-disable-next-line no-await-in-loop -- по одной записи: в памяти держим не больше одного распакованного файла
      const content = await unpack(entry, bytesLeft)
      if (content === null) {
        return 'too_large'
      }
      bytesLeft -= content.length
      elementsLeft -= countElements(content)
      if (elementsLeft < 0) {
        return 'too_large'
      }
    }
    return 'ok'
  } catch (error) {
    if (error instanceof MalformedArchiveError || error instanceof RangeError) {
      return 'malformed'
    }
    throw error
  }
}

function readEntries(file: Buffer): readonly ArchiveEntry[] {
  const eocd = file.lastIndexOf(EOCD_SIGNATURE)
  if (eocd < 0 || eocd + EOCD_SIZE > file.length) {
    throw new MalformedArchiveError('end of central directory not found')
  }
  const directoryStart = file.readUInt32LE(eocd + EOCD_DIRECTORY_START_OFFSET)
  // Равенство исключает ZIP64 (смещение 0xFFFFFFFF) и посторонние данные перед архивом.
  if (directoryStart + file.readUInt32LE(eocd + EOCD_DIRECTORY_SIZE_OFFSET) !== eocd) {
    throw new MalformedArchiveError('central directory does not end at EOCD')
  }
  const entries: ArchiveEntry[] = []
  let cursor = directoryStart
  while (cursor < eocd) {
    if (file.readUInt32LE(cursor) !== DIRECTORY_SIGNATURE) {
      throw new MalformedArchiveError('bad central directory entry')
    }
    entries.push(readEntry(file, cursor))
    cursor +=
      DIRECTORY_HEADER_SIZE +
      file.readUInt16LE(cursor + DIRECTORY_NAME_LENGTH_OFFSET) +
      file.readUInt16LE(cursor + DIRECTORY_EXTRA_LENGTH_OFFSET) +
      file.readUInt16LE(cursor + DIRECTORY_COMMENT_LENGTH_OFFSET)
  }
  return entries
}

function readEntry(file: Buffer, cursor: number): ArchiveEntry {
  const local = file.readUInt32LE(cursor + DIRECTORY_LOCAL_OFFSET)
  const isEncrypted = (file.readUInt16LE(cursor + DIRECTORY_FLAGS_OFFSET) & ENCRYPTED_FLAG) !== 0
  if (isEncrypted || file.readUInt32LE(local) !== LOCAL_SIGNATURE) {
    throw new MalformedArchiveError('bad local file header')
  }
  const start =
    local +
    LOCAL_HEADER_SIZE +
    file.readUInt16LE(local + LOCAL_NAME_LENGTH_OFFSET) +
    file.readUInt16LE(local + LOCAL_EXTRA_LENGTH_OFFSET)
  const end = start + file.readUInt32LE(cursor + DIRECTORY_PACKED_SIZE_OFFSET)
  if (end > file.length) {
    throw new MalformedArchiveError('entry data is out of bounds')
  }
  return { method: file.readUInt16LE(cursor + DIRECTORY_METHOD_OFFSET), packed: file.subarray(start, end) }
}

/** `null` — распакованный размер превысил бюджет; `maxOutputLength` прерывает распаковку, не дожидаясь конца. */
async function unpack(entry: ArchiveEntry, maxBytes: number): Promise<Buffer | null> {
  if (entry.method === METHOD_STORED) {
    return entry.packed.length > maxBytes ? null : entry.packed
  }
  if (entry.method !== METHOD_DEFLATED) {
    throw new MalformedArchiveError('unsupported compression method')
  }
  if (entry.packed.length === 0) {
    return entry.packed
  }
  try {
    return await inflateRawAsync(entry.packed, { maxOutputLength: Math.max(maxBytes, 1) })
  } catch (error) {
    if (error instanceof RangeError && 'code' in error && error.code === 'ERR_BUFFER_TOO_LARGE') {
      return null
    }
    throw new MalformedArchiveError('entry cannot be inflated')
  }
}

function countElements(content: Buffer): number {
  let count = 0
  let index = content.indexOf(TAG_OPEN)
  while (index !== -1) {
    const next = content[index + 1]
    if (next !== undefined && !NOT_ELEMENT_START.has(next)) {
      count += 1
    }
    index = content.indexOf(TAG_OPEN, index + 1)
  }
  return count
}
