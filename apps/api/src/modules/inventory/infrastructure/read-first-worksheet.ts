/** Загрузка первого листа `.xlsx` из недоверенного файла: до вызова архив обязан пройти `checkXlsxArchive`. */
import ExcelJS from 'exceljs'
import { ExcelTemplateHeaderMismatchError } from '@dorutj/contracts'

/**
 * Разделы листа, которые импорту не нужны. `cols`, `mergeCells`, `dataValidations` и `conditionalFormatting` ещё и опасны:
 * ExcelJS создаёт объекты на весь указанный диапазон, и одна строка XML занимает сотни мегабайт памяти.
 */
const IGNORED_WORKSHEET_NODES = [
  'cols',
  'mergeCells',
  'dataValidations',
  'conditionalFormatting',
  'hyperlinks',
  'drawing',
  'legacyDrawing',
  'picture',
  'tableParts',
  'extLst',
]

export async function readFirstWorksheet(file: Buffer): Promise<ExcelJS.Worksheet> {
  const workbook = new ExcelJS.Workbook()
  // Именованные диапазоны импорту не нужны, а ExcelJS создаёт объект на каждую ячейку диапазона.
  Object.defineProperty(workbook.definedNames, 'model', { get: () => [], set: () => undefined })
  try {
    // Расхождение `@types/node` транзитивной зависимости `exceljs` → `fast-csv` — тот же
    // обход, что `inventory-import-template.controller.spec.ts` (DTJ-159), не ошибка кода.
    await workbook.xlsx.load(file as unknown as Parameters<typeof workbook.xlsx.load>[0], {
      ignoreNodes: IGNORED_WORKSHEET_NODES,
    })
  } catch {
    // Архив цел, но это не книга Excel: для пользователя это неподходящий файл, а не сбой сервера.
    throw unreadableWorkbookError()
  }
  const worksheet = workbook.worksheets[0]
  if (worksheet === undefined) {
    throw new ExcelTemplateHeaderMismatchError({ reason: 'uploaded workbook has no worksheets' })
  }
  return worksheet
}

export function unreadableWorkbookError(): ExcelTemplateHeaderMismatchError {
  return new ExcelTemplateHeaderMismatchError({ reason: 'uploaded file is not a readable xlsx workbook' })
}
