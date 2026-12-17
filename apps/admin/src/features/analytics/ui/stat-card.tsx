import type { ReactElement, ReactNode } from 'react'

export type StatCardTone = 'default' | 'accent' | 'success'

const TONE_CLASS: Readonly<Record<StatCardTone, string>> = {
  default: 'border-line bg-surface',
  accent: 'border-accent bg-surface',
  success: 'border-success-border bg-success-bg text-success-text',
}

export interface StatCardProps {
  readonly testId: string
  readonly title: string
  readonly value: string
  readonly tone?: StatCardTone
  readonly children?: ReactNode
}

/** Карточка-показатель: подпись, крупное значение, необязательное пояснение. */
export const StatCard = ({
  testId,
  title,
  value,
  tone = 'default',
  children,
}: StatCardProps): ReactElement => (
  <div data-testid={testId} className={`flex flex-col gap-1 rounded-card border p-5 ${TONE_CLASS[tone]}`}>
    <div className="text-sm text-ink-muted">{title}</div>
    <div className="text-3xl font-bold">{value}</div>
    {children}
  </div>
)

export interface BarProps {
  /** Доля заполнения, 0–100. */
  readonly percent: number
}

/** Горизонтальная полоса-индикатор; ширина — единственное динамическое значение, поэтому inline `width`. */
export const Bar = ({ percent }: BarProps): ReactElement => (
  <div className="h-3.5 overflow-hidden rounded-full bg-page" role="presentation">
    <div className="h-full rounded-full bg-accent" style={{ width: `${String(percent)}%` }} />
  </div>
)
