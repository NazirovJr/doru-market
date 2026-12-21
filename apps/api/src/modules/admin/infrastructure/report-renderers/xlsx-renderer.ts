// exceljs — уже используется inventory (xlsx-excel-inventory-parser.adapter.ts), переиспользован, не заведён заново.
import ExcelJS from 'exceljs'
import type { ReportExportColumnDto } from '@dorutj/contracts'

const SHEET_NAME = 'export'

// Объект вида { formula } ExcelJS записал бы как живую формулу; строки он всегда пишет текстом.
function toCellValue(value: unknown): unknown {
  return typeof value === 'object' && value !== null && !(value instanceof Date)
    ? JSON.stringify(value)
    : value
}

export async function renderXlsx(
  rows: readonly Record<string, unknown>[],
  columns: readonly ReportExportColumnDto[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet(SHEET_NAME)
  worksheet.columns = columns.map((column) => ({ header: column.header, key: column.key }))
  for (const row of rows) {
    worksheet.addRow(Object.fromEntries(Object.entries(row).map(([key, value]) => [key, toCellValue(value)])))
  }
  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}
