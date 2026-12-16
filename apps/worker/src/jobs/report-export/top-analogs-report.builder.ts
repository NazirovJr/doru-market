// Те же данные, что экран admin `top-analogs` (apps/api `getTopAnalogsBySavings` + имя из `medicines`); SQL продублирован — worker не импортирует код api.
import { Inject, Injectable } from '@nestjs/common'
import type { Pool } from 'pg'
import { REPORT_EXPORT_DB_POOL } from './report-export.constants.js'
import type { ReportExportDataset } from './report-export-data-builder.port.js'
import { parseReportPeriod, requireTenantId } from './report-period.util.js'

export const TOP_ANALOGS_REPORT_TYPE = 'top-analogs'
const TOP_ANALOGS_LIMIT = 100

interface TopAnalogsRow {
  readonly medicine_id: string
  readonly medicine_name: string | null
  readonly avg_savings_diram: string
  readonly times_shown: string
  readonly converted_count: string
}

const TOP_ANALOGS_SQL = `
  WITH shown AS (
    SELECT medicine_id, session_id, savings_diram, occurred_at
    FROM product_events
    WHERE tenant_id = $1 AND event_type = 'analog_shown' AND medicine_id IS NOT NULL
      AND occurred_at >= $2 AND occurred_at < $3
  ), agg AS (
    SELECT s.medicine_id,
      AVG(s.savings_diram)::text AS avg_savings_diram,
      COUNT(*)::text AS times_shown,
      COUNT(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM product_events op
        WHERE op.tenant_id = $1 AND op.event_type = 'order_placed'
          AND op.session_id = s.session_id AND op.medicine_id = s.medicine_id
          AND op.occurred_at >= s.occurred_at
      ))::text AS converted_count
    FROM shown s GROUP BY s.medicine_id ORDER BY COUNT(*) DESC LIMIT $4
  )
  SELECT a.medicine_id, m.trade_name AS medicine_name, a.avg_savings_diram, a.times_shown, a.converted_count
  FROM agg a LEFT JOIN medicines m ON m.id = a.medicine_id
  ORDER BY a.times_shown::int DESC
`

const COLUMNS = [
  { key: 'medicineName', header: 'medicineName' },
  { key: 'avgSavingsDiram', header: 'avgSavingsDiram' },
  { key: 'timesShown', header: 'timesShown' },
  { key: 'conversionToOrder', header: 'conversionToOrder' },
] as const

@Injectable()
export class TopAnalogsReportBuilder {
  public constructor(@Inject(REPORT_EXPORT_DB_POOL) private readonly pool: Pool) {}

  public async build(params: Readonly<Record<string, unknown>>): Promise<ReportExportDataset> {
    const tenantId = requireTenantId(params.tenantId)
    const range = parseReportPeriod(params.period)
    const result = await this.pool.query<TopAnalogsRow>(TOP_ANALOGS_SQL, [tenantId, range.start, range.end, TOP_ANALOGS_LIMIT])
    const rows = result.rows.map((row) => {
      const timesShown = Number(row.times_shown)
      return {
        medicineName: row.medicine_name ?? row.medicine_id,
        avgSavingsDiram: Math.round(Number(row.avg_savings_diram)),
        timesShown,
        conversionToOrder: timesShown === 0 ? 0 : Number(row.converted_count) / timesShown,
      }
    })
    return { rows, columns: COLUMNS }
  }
}
