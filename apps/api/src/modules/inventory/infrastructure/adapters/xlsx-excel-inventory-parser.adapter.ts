/**
 * `XlsxExcelInventoryParserAdapter` (SRS-INV-012/013/014) — `exceljs`-реализация `ExcelInventoryParserPort`.
 *
 * Формат определяется по сигнатуре байтов, а не по `mimeType`: `.xlsx` — ZIP (`PK`), а `Content-Type` для `.csv`
 * зависит от ОС/локали (`text/csv`, `application/vnd.ms-excel`, `text/plain`). `mimeType` порт принимает, но не использует.
 *
 * CSV читается через `workbook.csv.read()` (fast-csv); ведущий UTF-8 BOM снимается вручную: генератор шаблона пишет CSV
 * с BOM (иначе Excel на Windows портит кириллицу), а fast-csv сам его не убирает.
 *
 * Дата: если `cell.effectiveType === Date` (Excel мог переопределить `numFmt='@'` шаблона) или текст не подходит под
 * `ДД.ММ.ГГГГ`, строка отклоняется как `ambiguous_date_format` (SRS-INV-013), парсер формат не угадывает.
 * Штрихкод на этом уровне не валидируется и сохраняется как есть для аудита (SRS-DOM-076/177).
 *
 * Файл присылает пользователь, поэтому до ExcelJS он проходит `checkXlsxArchive` (потолок распакованного размера и числа
 * XML-элементов), а разделы, которые ExcelJS разворачивает в память по диапазону из файла, не читаются вовсе.
 *
 * `rawRow` у `RejectedExcelRow` — те же snake_case ключи, что `rowToPayload` REST-канала
 * (`inventory-batch-update.controller.ts`), чтобы отчёт об ошибках не различал источник (парсер или use case).
 */
import { Inject, Injectable } from '@nestjs/common'
import { Readable } from 'node:stream'
import ExcelJS from 'exceljs'
import { ExcelImportRowLimitExceededError, ExcelTemplateHeaderMismatchError } from '@dorutj/contracts'
import { AppConfigService } from '@/config/app-config.service.js'
import { Money } from '@/shared-kernel/domain/value-objects/money.vo.js'
import {
  INVENTORY_IMPORT_TEMPLATE_HEADERS,
  type InventoryImportTemplateField,
} from '@/modules/inventory/infrastructure/inventory-import-template.constants.js'
import {
  readFirstWorksheet,
  unreadableWorkbookError,
} from '@/modules/inventory/infrastructure/read-first-worksheet.js'
import {
  checkXlsxArchive,
  type XlsxArchiveLimits,
} from '@/modules/inventory/infrastructure/xlsx-archive-limits.js'
import type {
  ExcelInventoryParserPort,
  ExcelInventoryParseResult,
  ParsedExcelRow,
  RejectedExcelRow,
} from '@/modules/inventory/application/ports/excel-inventory-parser.port.js'

const ZIP_MAGIC_BYTE_0 = 0x50 // 'P'
const ZIP_MAGIC_BYTE_1 = 0x4b // 'K'
const UTF8_BOM = '﻿'
const EXPIRY_DATE_PATTERN = /^(\d{2})\.(\d{2})\.(\d{4})$/
const HEADER_ROW_NUMBER = 1
const FIRST_DATA_ROW_NUMBER = 2

const BYTES_PER_MEGABYTE = 1_048_576
const BASE_UNPACKED_BYTES = 10 * BYTES_PER_MEGABYTE
const UNPACKED_BYTES_PER_ROW = 2_048
const BASE_ELEMENTS = 200_000
/** Строка шаблона — 10 колонок, это до 41 элемента (`<row>`, `<c><v>`, `<si><t>`); запас на свои колонки аптеки. */
const ELEMENTS_PER_ROW = 90
/** Предел строк листа в формате `.xlsx`. */
const MAX_WORKSHEET_ROWS = 1_048_576
/** Колонки правее не просматриваются: ячейка в колонке XFD заставила бы обходить 16 384 пустых мест в каждой строке. */
const MAX_SCANNED_COLUMNS = 200

type HeaderColumnMap = ReadonlyMap<InventoryImportTemplateField, number>

type RowParseResult =
  | { readonly ok: true; readonly row: ParsedExcelRow }
  | { readonly ok: false; readonly errorCode: RejectedExcelRow['errorCode']; readonly reason: string }

@Injectable()
export class XlsxExcelInventoryParserAdapter implements ExcelInventoryParserPort {
  constructor(@Inject(AppConfigService) private readonly config: AppConfigService) {}

  async parse(file: Buffer, _mimeType: string): Promise<ExcelInventoryParseResult> {
    const worksheet = await this.loadWorksheet(file)
    const headerMap = this.buildHeaderColumnMap(worksheet)
    this.assertRequiredHeadersPresent(headerMap)
    const dataRows = this.collectNonEmptyDataRows(worksheet)
    this.assertWithinRowLimit(dataRows.length)
    return this.parseDataRows(dataRows, headerMap)
  }

  private async loadWorksheet(file: Buffer): Promise<ExcelJS.Worksheet> {
    if (isZipSignature(file)) {
      await this.assertArchiveWithinLimits(file)
      return readFirstWorksheet(file)
    }
    const text = file.toString('utf-8')
    const withoutBom = text.startsWith(UTF8_BOM) ? text.slice(UTF8_BOM.length) : text
    this.assertCsvWithinLimits(withoutBom)
    const workbook = new ExcelJS.Workbook()
    return workbook.csv.read(Readable.from(withoutBom))
  }

  private archiveLimits(): XlsxArchiveLimits {
    const maxRows = this.config.excelImportMaxRows
    return {
      maxUnpackedBytes: BASE_UNPACKED_BYTES + maxRows * UNPACKED_BYTES_PER_ROW,
      maxElements: BASE_ELEMENTS + maxRows * ELEMENTS_PER_ROW,
    }
  }

  private async assertArchiveWithinLimits(file: Buffer): Promise<void> {
    const result = await checkXlsxArchive(file, this.archiveLimits())
    if (result === 'malformed') {
      throw unreadableWorkbookError()
    }
    if (result === 'too_large') {
      throw this.fileTooLargeError()
    }
  }

  /** Ячеек в CSV не больше, чем запятых и переводов строк: дешёвая оценка до разбора. */
  private assertCsvWithinLimits(text: string): void {
    let cellsLeft = this.archiveLimits().maxElements
    for (const _separator of text.matchAll(/[,\r\n]/g)) {
      cellsLeft -= 1
      if (cellsLeft < 0) {
        throw this.fileTooLargeError()
      }
    }
  }

  private fileTooLargeError(): ExcelImportRowLimitExceededError {
    return new ExcelImportRowLimitExceededError({
      maxRows: this.config.excelImportMaxRows,
      reason: 'unpacked file is too large',
    })
  }

  /** `Map<field, 1-based columnNumber>` по фактическому файлу — валидация по заголовку, не позиции. */
  private buildHeaderColumnMap(worksheet: ExcelJS.Worksheet): HeaderColumnMap {
    const columnByHeaderText = new Map<string, number>()
    worksheet.getRow(HEADER_ROW_NUMBER).eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = cell.text.trim()
      if (text.length > 0) columnByHeaderText.set(text, colNumber)
    })
    const map = new Map<InventoryImportTemplateField, number>()
    for (const spec of INVENTORY_IMPORT_TEMPLATE_HEADERS) {
      const column = columnByHeaderText.get(spec.header)
      if (column !== undefined) map.set(spec.field, column)
    }
    return map
  }

  private assertRequiredHeadersPresent(headerMap: HeaderColumnMap): void {
    const missingHeaders = INVENTORY_IMPORT_TEMPLATE_HEADERS.filter(
      (spec) => spec.required && !headerMap.has(spec.field),
    ).map((spec) => spec.header)
    if (missingHeaders.length > 0) {
      throw new ExcelTemplateHeaderMismatchError({ missingHeaders })
    }
  }

  /** Пропускает полностью пустые строки (частый хвост реальных Excel-файлов), не считает их данными. */
  private collectNonEmptyDataRows(worksheet: ExcelJS.Worksheet): readonly ExcelJS.Row[] {
    const rows: ExcelJS.Row[] = []
    const lastRowNumber = Math.min(worksheet.rowCount, MAX_WORKSHEET_ROWS)
    for (let r = FIRST_DATA_ROW_NUMBER; r <= lastRowNumber; r += 1) {
      // `findRow`, а не `getRow`: `getRow` создаёт объект на каждую пропущенную строку.
      const row = worksheet.findRow(r)
      if (row !== undefined && !isRowEmpty(row)) rows.push(row)
    }
    return rows
  }

  private assertWithinRowLimit(dataRowCount: number): void {
    const maxRows = this.config.excelImportMaxRows
    if (dataRowCount > maxRows) {
      throw new ExcelImportRowLimitExceededError({ rowCount: dataRowCount, maxRows })
    }
  }

  private parseDataRows(rows: readonly ExcelJS.Row[], headerMap: HeaderColumnMap): ExcelInventoryParseResult {
    const parsedRows: ParsedExcelRow[] = []
    const rejectedRows: RejectedExcelRow[] = []
    rows.forEach((row, rowIndex) => {
      const result = parseRow(rowIndex, row, headerMap)
      if (result.ok) {
        parsedRows.push(result.row)
        return
      }
      rejectedRows.push({
        rowIndex,
        errorCode: result.errorCode,
        reason: result.reason,
        rawRow: extractRawRow(row, headerMap),
      })
    })
    return { rows: parsedRows, rejectedRows }
  }
}

function isZipSignature(file: Buffer): boolean {
  return file.length >= 2 && file[0] === ZIP_MAGIC_BYTE_0 && file[1] === ZIP_MAGIC_BYTE_1
}

function isRowEmpty(row: ExcelJS.Row): boolean {
  const lastColumn = Math.min(row.cellCount, MAX_SCANNED_COLUMNS)
  for (let column = 1; column <= lastColumn; column += 1) {
    const cell = row.findCell(column)
    if (cell !== undefined && cell.type !== ExcelJS.ValueType.Null) return false
  }
  return true
}

function cellText(row: ExcelJS.Row, headerMap: HeaderColumnMap, field: InventoryImportTemplateField): string {
  const column = headerMap.get(field)
  if (column === undefined) return ''
  return row.getCell(column).text.trim()
}

function isNativeDateCell(
  row: ExcelJS.Row,
  headerMap: HeaderColumnMap,
  field: InventoryImportTemplateField,
): boolean {
  const column = headerMap.get(field)
  if (column === undefined) return false
  return row.getCell(column).effectiveType === ExcelJS.ValueType.Date
}

/** snake_case — см. JSDoc файла («rawRow ... те же ключи, что rowToPayload REST-канала»). */
function extractRawRow(row: ExcelJS.Row, headerMap: HeaderColumnMap): Readonly<Record<string, unknown>> {
  return {
    raw_barcode: cellText(row, headerMap, 'rawBarcode'),
    internal_sku: cellText(row, headerMap, 'internalSku'),
    raw_trade_name: cellText(row, headerMap, 'rawTradeName'),
    raw_dosage_form: cellText(row, headerMap, 'rawDosageForm'),
    raw_dosage_strength: cellText(row, headerMap, 'rawDosageStrength'),
    raw_manufacturer_name: cellText(row, headerMap, 'rawManufacturerName'),
    price_diram: cellText(row, headerMap, 'priceDiram'),
    quantity: cellText(row, headerMap, 'quantity'),
    expires_at: cellText(row, headerMap, 'expiresAtIso'),
    batch_number: cellText(row, headerMap, 'batchNumber'),
  }
}

interface RequiredFieldTexts {
  readonly internalSku: string
  readonly rawTradeName: string
  readonly priceText: string
  readonly quantityText: string
  readonly expiryText: string
}

/** `null` — хотя бы одна из 5 обязательных колонок пуста (`missing_required_field`, вызывающая сторона решает код). */
function extractRequiredFieldTexts(row: ExcelJS.Row, headerMap: HeaderColumnMap): RequiredFieldTexts | null {
  const fields: RequiredFieldTexts = {
    internalSku: cellText(row, headerMap, 'internalSku'),
    rawTradeName: cellText(row, headerMap, 'rawTradeName'),
    priceText: cellText(row, headerMap, 'priceDiram'),
    quantityText: cellText(row, headerMap, 'quantity'),
    expiryText: cellText(row, headerMap, 'expiresAtIso'),
  }
  const isAnyEmpty = Object.values(fields).some((value) => value === '')
  return isAnyEmpty ? null : fields
}

type QuantityParseResult =
  | { readonly ok: true; readonly quantity: number }
  | { readonly ok: false; readonly errorCode: 'invalid_quantity'; readonly reason: string }

function parseQuantity(quantityText: string): QuantityParseResult {
  const quantity = Number(quantityText)
  if (!Number.isInteger(quantity) || quantity < 0) {
    return {
      ok: false,
      errorCode: 'invalid_quantity',
      reason: `quantity must be a non-negative integer: "${quantityText}"`,
    }
  }
  return { ok: true, quantity }
}

type ExpiryParseResult =
  | { readonly ok: true; readonly expiresAtIso: string }
  | { readonly ok: false; readonly errorCode: 'ambiguous_date_format'; readonly reason: string }

/** Нативная Excel-дата ИЛИ несовпадение строгого `ДД.ММ.ГГГГ` — обе ветки `ambiguous_date_format` (SRS-INV-013). */
function parseExpiryIso(row: ExcelJS.Row, headerMap: HeaderColumnMap, expiryText: string): ExpiryParseResult {
  if (isNativeDateCell(row, headerMap, 'expiresAtIso')) {
    return {
      ok: false,
      errorCode: 'ambiguous_date_format',
      reason: 'expiry cell holds a native date value, expected literal text "ДД.ММ.ГГГГ"',
    }
  }
  const dateMatch = EXPIRY_DATE_PATTERN.exec(expiryText)
  if (dateMatch === null) {
    return {
      ok: false,
      errorCode: 'ambiguous_date_format',
      reason: `expiry date must match ДД.ММ.ГГГГ exactly: "${expiryText}"`,
    }
  }
  const [, day, month, year] = dateMatch
  return { ok: true, expiresAtIso: `${year ?? ''}-${month ?? ''}-${day ?? ''}` }
}

/** Построчная валидация (SRS-INV-012/013) — первая провалившаяся проверка решает `errorCode`. */
function parseRow(rowIndex: number, row: ExcelJS.Row, headerMap: HeaderColumnMap): RowParseResult {
  const fields = extractRequiredFieldTexts(row, headerMap)
  if (fields === null) {
    return {
      ok: false,
      errorCode: 'missing_required_field',
      reason: 'a required column is empty for this row',
    }
  }
  const priceResult = parsePriceDiram(fields.priceText)
  if (!priceResult.ok) return priceResult
  const quantityResult = parseQuantity(fields.quantityText)
  if (!quantityResult.ok) return quantityResult
  const expiryResult = parseExpiryIso(row, headerMap, fields.expiryText)
  if (!expiryResult.ok) return expiryResult

  return {
    ok: true,
    row: {
      rowIndex,
      internalSku: fields.internalSku,
      rawBarcode: cellText(row, headerMap, 'rawBarcode') || null,
      rawTradeName: fields.rawTradeName,
      rawDosageForm: cellText(row, headerMap, 'rawDosageForm') || null,
      rawDosageStrength: cellText(row, headerMap, 'rawDosageStrength') || null,
      rawManufacturerName: cellText(row, headerMap, 'rawManufacturerName') || null,
      priceDiram: priceResult.priceDiram,
      quantity: quantityResult.quantity,
      expiresAtIso: expiryResult.expiresAtIso,
      batchNumber: cellText(row, headerMap, 'batchNumber') || null,
    },
  }
}

/** `Money.fromDbDecimalTjs` (та же VO-конвертация, что БД legacy decimal) — `priceText` уже прошёл `>0`-проверку. */
function parsePriceDiram(
  priceText: string,
):
  | { readonly ok: true; readonly priceDiram: bigint }
  | { readonly ok: false; readonly errorCode: 'invalid_price'; readonly reason: string } {
  const priceTjs = Number(priceText.replace(',', '.'))
  if (!Number.isFinite(priceTjs) || priceTjs <= 0) {
    return {
      ok: false,
      errorCode: 'invalid_price',
      reason: `price must be a positive number: "${priceText}"`,
    }
  }
  try {
    return { ok: true, priceDiram: Money.fromDbDecimalTjs(priceTjs.toFixed(2)).diram }
  } catch {
    return { ok: false, errorCode: 'invalid_price', reason: `price could not be parsed: "${priceText}"` }
  }
}
