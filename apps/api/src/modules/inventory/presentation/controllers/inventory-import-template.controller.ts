/**
 * `InventoryImportTemplateController` (SRS-INV-012) — `GET /api/v1/inventory-import-template[?format=csv]`: шаблон
 * остатков для аптек без автоматизации (Charter §5). Заголовки — единый источник `INVENTORY_IMPORT_TEMPLATE_HEADERS`
 * (`infrastructure/inventory-import-template.constants.ts`), общий с парсером.
 *
 * RBAC: `pharmacy_admin`/`super_admin`, не `pharmacist` (`inventory:ingest`, `12-api-conventions-auth-tenancy.md` §4).
 * `TenantScopeGuard` глобальный (`APP_GUARD` в `tenancy.module.ts`). Ответ — вложение через голый `@Res()`
 * (без `passthrough`): `ResponseInterceptor` оборачивает JSON в `{data, meta}`, что несовместимо с `.xlsx`/`.csv`.
 *
 * «Срок годности» — текстовая колонка (`numFmt = '@'`, SRS-INV-013): иначе Excel подставит локальный формат даты и
 * импорт вернёт `ambiguous_date_format`. Строка-пример не добавлена: её могли бы случайно загрузить как реальную.
 */
import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import ExcelJS from 'exceljs'
import { AuthGuard, Roles, RolesGuard } from '@/modules/auth/index.js'
import {
  INVENTORY_IMPORT_TEMPLATE_EXPIRY_HEADER,
  INVENTORY_IMPORT_TEMPLATE_FILENAME_CSV,
  INVENTORY_IMPORT_TEMPLATE_FILENAME_XLSX,
  INVENTORY_IMPORT_TEMPLATE_HEADERS,
  INVENTORY_IMPORT_TEMPLATE_SHEET_NAME,
} from '@/modules/inventory/infrastructure/inventory-import-template.constants.js'

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const CSV_CONTENT_TYPE = 'text/csv; charset=utf-8'
const MIN_COLUMN_WIDTH = 14
const COLUMN_WIDTH_PADDING = 2
const CSV_FORMAT_QUERY_VALUE = 'csv'

/** Строит книгу с ОДНОЙ строкой заголовков — переиспользуется и `.xlsx`, и `.csv` веткой. */
export function buildInventoryImportTemplateWorkbook(): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet(INVENTORY_IMPORT_TEMPLATE_SHEET_NAME)
  worksheet.addRow(INVENTORY_IMPORT_TEMPLATE_HEADERS.map((spec) => spec.header))
  INVENTORY_IMPORT_TEMPLATE_HEADERS.forEach((spec, index) => {
    const column = worksheet.getColumn(index + 1)
    column.width = Math.max(spec.header.length + COLUMN_WIDTH_PADDING, MIN_COLUMN_WIDTH)
    if (spec.header === INVENTORY_IMPORT_TEMPLATE_EXPIRY_HEADER) {
      column.numFmt = '@'
    }
  })
  return workbook
}

@Controller({ path: 'inventory-import-template', version: '1' })
@UseGuards(AuthGuard, RolesGuard)
@Roles('pharmacy_admin', 'super_admin')
export class InventoryImportTemplateController {
  @Get()
  async download(
    @Query('format') format: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const workbook = buildInventoryImportTemplateWorkbook()
    if (format === CSV_FORMAT_QUERY_VALUE) {
      await this.sendCsv(workbook, reply)
      return
    }
    await this.sendXlsx(workbook, reply)
  }

  private async sendXlsx(workbook: ExcelJS.Workbook, reply: FastifyReply): Promise<void> {
    const buffer = await workbook.xlsx.writeBuffer()
    reply.header('content-type', XLSX_CONTENT_TYPE)
    reply.header('content-disposition', `attachment; filename="${INVENTORY_IMPORT_TEMPLATE_FILENAME_XLSX}"`)
    reply.send(buffer)
  }

  /** UTF-8 с BOM (`formatterOptions.writeBOM`) — Excel на Windows иначе портит кириллицу. */
  private async sendCsv(workbook: ExcelJS.Workbook, reply: FastifyReply): Promise<void> {
    const buffer = await workbook.csv.writeBuffer({ formatterOptions: { writeBOM: true } })
    reply.header('content-type', CSV_CONTENT_TYPE)
    reply.header('content-disposition', `attachment; filename="${INVENTORY_IMPORT_TEMPLATE_FILENAME_CSV}"`)
    reply.send(buffer)
  }
}
