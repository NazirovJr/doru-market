// Те же данные, что экран admin `onboarding-funnel` (apps/api `reviewDurationStatsQuery`); SQL продублирован — worker не импортирует код api.
import { Inject, Injectable } from '@nestjs/common'
import type { Pool } from 'pg'
import { REPORT_EXPORT_DB_POOL } from './report-export.constants.js'
import type { ReportExportDataset } from './report-export-data-builder.port.js'
import { parseReportPeriod, requireTenantId } from './report-period.util.js'

export const ONBOARDING_FUNNEL_REPORT_TYPE = 'onboarding-funnel'

interface FunnelRow {
  readonly decision: 'approved' | 'rejected'
  readonly avg_hours: string
  readonly cnt: string
}

const ONBOARDING_FUNNEL_SQL = `
  WITH last_action AS (
    SELECT DISTINCT ON (chain_id) chain_id, action, created_at AS resolved_at
    FROM onboarding_review_log WHERE chain_id IS NOT NULL
    ORDER BY chain_id, created_at DESC
  ), resolved AS (
    SELECT chain_id, action, resolved_at FROM last_action WHERE action IN ('approve', 'reject')
  ), log_with_next AS (
    SELECT chain_id, action, created_at,
      LEAD(created_at) OVER (PARTITION BY chain_id ORDER BY created_at) AS next_created_at
    FROM onboarding_review_log WHERE chain_id IS NOT NULL
  ), paused AS (
    SELECT l.chain_id, SUM(l.next_created_at - l.created_at) AS paused_interval
    FROM log_with_next l JOIN pharmacy_chains pc ON pc.id = l.chain_id
    WHERE l.action = 'changes_requested' AND l.next_created_at IS NOT NULL AND l.created_at >= pc.submitted_at
    GROUP BY l.chain_id
  )
  SELECT CASE r.action WHEN 'approve' THEN 'approved' ELSE 'rejected' END AS decision,
    (AVG(EXTRACT(EPOCH FROM (r.resolved_at - pc.submitted_at - COALESCE(p.paused_interval, interval '0'))) / 3600))::text AS avg_hours,
    COUNT(*)::text AS cnt
  FROM resolved r
  JOIN pharmacy_chains pc ON pc.id = r.chain_id
  LEFT JOIN paused p ON p.chain_id = r.chain_id
  WHERE pc.tenant_id = $1 AND pc.submitted_at IS NOT NULL AND r.resolved_at >= $2 AND r.resolved_at < $3
  GROUP BY r.action
`

const COLUMNS = [
  { key: 'decision', header: 'decision' },
  { key: 'averageDurationHours', header: 'averageDurationHours' },
  { key: 'count', header: 'count' },
] as const

@Injectable()
export class OnboardingFunnelReportBuilder {
  public constructor(@Inject(REPORT_EXPORT_DB_POOL) private readonly pool: Pool) {}

  public async build(params: Readonly<Record<string, unknown>>): Promise<ReportExportDataset> {
    const tenantId = requireTenantId(params.tenantId)
    const range = parseReportPeriod(params.period)
    const result = await this.pool.query<FunnelRow>(ONBOARDING_FUNNEL_SQL, [tenantId, range.start, range.end])
    const rows = result.rows.map((row) => ({
      decision: row.decision,
      averageDurationHours: Number(row.avg_hours),
      count: Number(row.cnt),
    }))
    return { rows, columns: COLUMNS }
  }
}
