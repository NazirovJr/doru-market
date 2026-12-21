/** Собирает ZIP вручную: тестам нужны архивы, которые нормальная библиотека не создаст (чужие смещения, методы сжатия). */
import { crc32, deflateRawSync } from 'node:zlib'

const LOCAL_SIGNATURE = 0x04034b50
const DIRECTORY_SIGNATURE = 0x02014b50
const EOCD_SIGNATURE = 0x06054b50
const METHOD_DEFLATED = 8

export interface ZipFixtureEntry {
  readonly name: string
  readonly content: string | Buffer
  readonly method?: number
  readonly flags?: number
  /** Размер, который архив заявляет о себе; по умолчанию настоящий. */
  readonly declaredSize?: number
}

interface PackedEntry {
  readonly local: Buffer
  readonly directory: Buffer
}

export function buildZip(entries: readonly ZipFixtureEntry[]): Buffer {
  const locals: Buffer[] = []
  const directories: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const packed = packEntry(entry, offset)
    locals.push(packed.local)
    directories.push(packed.directory)
    offset += packed.local.length
  }
  const directory = Buffer.concat(directories)
  const counters = [u16(0), u16(0), u16(entries.length), u16(entries.length)]
  const eocd = [u32(EOCD_SIGNATURE), ...counters, u32(directory.length), u32(offset), u16(0)]
  return Buffer.concat([...locals, directory, ...eocd])
}

function packEntry(entry: ZipFixtureEntry, offset: number): PackedEntry {
  const content = Buffer.from(entry.content)
  const method = entry.method ?? METHOD_DEFLATED
  const data = method === METHOD_DEFLATED ? deflateRawSync(content) : content
  const name = Buffer.from(entry.name)
  const version = u16(0)
  // Общая часть локального заголовка и записи каталога: флаги, метод, время, CRC, размеры, длина имени и extra.
  const common = Buffer.concat([
    u16(entry.flags ?? 0),
    u16(method),
    u32(0),
    u32(crc32(content)),
    u32(data.length),
    u32(entry.declaredSize ?? content.length),
    u16(name.length),
    u16(0),
  ])
  // Длина комментария, номер диска, внутренние и внешние атрибуты — нули.
  const attributes = [u16(0), u16(0), u16(0), u32(0)]
  return {
    local: Buffer.concat([u32(LOCAL_SIGNATURE), version, common, name, data]),
    directory: Buffer.concat([
      u32(DIRECTORY_SIGNATURE),
      version,
      version,
      common,
      ...attributes,
      u32(offset),
      name,
    ]),
  }
}

function u16(value: number): Buffer {
  const buffer = Buffer.alloc(Uint16Array.BYTES_PER_ELEMENT)
  buffer.writeUInt16LE(value)
  return buffer
}

function u32(value: number): Buffer {
  const buffer = Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT)
  buffer.writeUInt32LE(value)
  return buffer
}

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE_RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const SPREADSHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

export interface MinimalXlsxParts {
  /** Содержимое `<worksheet>` целиком: `<sheetData>` и любые соседние разделы. */
  readonly worksheetBody: string
  readonly definedNames?: string
}

export function buildMinimalXlsx({ worksheetBody, definedNames = '' }: MinimalXlsxParts): Buffer {
  return buildZip([
    {
      name: '_rels/.rels',
      content: `<Relationships xmlns="${PACKAGE_RELATIONSHIPS}"><Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<workbook xmlns="${SPREADSHEET}" xmlns:r="${RELATIONSHIPS}"><sheets><sheet name="a" sheetId="1" r:id="rId1"/></sheets>${definedNames}</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<Relationships xmlns="${PACKAGE_RELATIONSHIPS}"><Relationship Id="rId1" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: `<worksheet xmlns="${SPREADSHEET}">${worksheetBody}</worksheet>`,
    },
  ])
}
