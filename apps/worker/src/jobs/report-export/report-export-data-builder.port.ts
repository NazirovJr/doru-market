import type { ReportExportColumnDto } from '@dorutj/contracts'

export interface ReportExportDataset {
  readonly rows: readonly Record<string, unknown>[]
  readonly columns: readonly ReportExportColumnDto[]
}

// Реализация — RegistryReportExportDataBuilder: неизвестный reportType → UnsupportedReportTypeError.
export interface ReportExportDataBuilderPort {
  build(reportType: string, params: Readonly<Record<string, unknown>>): Promise<ReportExportDataset>
}
