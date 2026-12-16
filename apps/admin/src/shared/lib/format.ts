import { formatDate, formatTime, toIntlLocale } from '@dorutj/i18n'
import { ADMIN_LOCALE } from '@/shared/config/locale'

const DIRAM_PER_SOMONI = 100
const SOMONI_FRACTION_DIGITS = 2
const EMPTY_PLACEHOLDER = '—'

/** Сумма в сомони из целых дирамов (без валютной подписи — её даёт заголовок колонки/ключ i18n). */
export function formatSomoni(diram: number): string {
  return new Intl.NumberFormat(toIntlLocale(ADMIN_LOCALE), {
    maximumFractionDigits: SOMONI_FRACTION_DIGITS,
  }).format(diram / DIRAM_PER_SOMONI)
}

/** `ДД.ММ.ГГГГ` из ISO-строки API (формат един для всех локалей, `SRS-UX-031`). */
export function formatIsoDate(iso: string): string {
  return formatDate(new Date(iso))
}

/** `ДД.ММ.ГГГГ ЧЧ:ММ` из ISO-строки API. */
export function formatIsoDateTime(iso: string): string {
  const date = new Date(iso)
  return `${formatDate(date)} ${formatTime(date)}`
}

/** Дата или прочерк для необязательных полей. */
export function formatIsoDateOrDash(iso: string | null): string {
  return iso === null ? EMPTY_PLACEHOLDER : formatIsoDate(iso)
}

/** Доля (0–1) в процентах без дробной части. */
export function formatPercent(rate: number): string {
  return new Intl.NumberFormat(toIntlLocale(ADMIN_LOCALE), {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(rate)
}
