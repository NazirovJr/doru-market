// Копия правил apps/api `get-funnel.use-case.ts:parsePeriod` — worker не импортирует код api; формат `YYYY-MM` | `YYYY-Www` (ISO, понедельник-старт), границы [start, end) в UTC.
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/
const WEEK_PATTERN = /^(\d{4})-W(\d{2})$/
const MIN_MONTH = 1
const MAX_MONTH = 12
const MIN_ISO_WEEK = 1
const MAX_ISO_WEEK = 53
const DAYS_PER_WEEK = 7
const MS_PER_DAY = 86_400_000
const ISO_WEEK1_ANCHOR_DAY = 4

export interface ReportPeriodRange {
  readonly start: Date
  readonly end: Date
}

export class InvalidReportParamsError extends Error {
  constructor(message: string) {
    super(`report-export: ${message}`)
    this.name = 'InvalidReportParamsError'
  }
}

export function parseReportPeriod(period: unknown): ReportPeriodRange {
  if (typeof period !== 'string') {
    throw new InvalidReportParamsError('params.period обязателен (YYYY-MM или YYYY-Www)')
  }
  const month = MONTH_PATTERN.exec(period)
  if (month !== null) {
    const monthNumber = Number(month[2])
    if (monthNumber < MIN_MONTH || monthNumber > MAX_MONTH) {
      throw new InvalidReportParamsError(`некорректный месяц в period "${period}"`)
    }
    const year = Number(month[1])
    return { start: new Date(Date.UTC(year, monthNumber - 1, 1)), end: new Date(Date.UTC(year, monthNumber, 1)) }
  }
  const week = WEEK_PATTERN.exec(period)
  if (week !== null) {
    const weekNumber = Number(week[2])
    if (weekNumber < MIN_ISO_WEEK || weekNumber > MAX_ISO_WEEK) {
      throw new InvalidReportParamsError(`некорректная ISO-неделя в period "${period}"`)
    }
    const start = isoWeekStart(Number(week[1]), weekNumber)
    return { start, end: new Date(start.getTime() + DAYS_PER_WEEK * MS_PER_DAY) }
  }
  throw new InvalidReportParamsError(`некорректный формат period "${period}" (ожидается YYYY-MM или YYYY-Www)`)
}

export function requireTenantId(tenantId: unknown): string {
  if (typeof tenantId !== 'string' || tenantId.length === 0) {
    throw new InvalidReportParamsError('params.tenantId обязателен')
  }
  return tenantId
}

function isoWeekStart(year: number, week: number): Date {
  const jan4 = new Date(Date.UTC(year, 0, ISO_WEEK1_ANCHOR_DAY))
  const weekday = jan4.getUTCDay() === 0 ? DAYS_PER_WEEK : jan4.getUTCDay()
  const week1Monday = new Date(jan4.getTime() - (weekday - 1) * MS_PER_DAY)
  return new Date(week1Monday.getTime() + (week - 1) * DAYS_PER_WEEK * MS_PER_DAY)
}
