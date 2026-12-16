import type { ReactElement, ReactNode } from 'react'

export interface PageShellProps {
  readonly title: string
  readonly description?: string
  /** Кнопки/переключатели справа от заголовка; на узком экране переносятся под него. */
  readonly actions?: ReactNode
  readonly testId?: string
  readonly children: ReactNode
}

/** Единая рамка страницы админки: заголовок h1, описание, блок действий и содержимое. */
export const PageShell = ({
  title,
  description,
  actions,
  testId,
  children,
}: PageShellProps): ReactElement => (
  <section className="mx-auto flex w-full max-w-6xl flex-col gap-6" data-testid={testId}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold text-ink">{title}</h1>
        {description !== undefined ? (
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p>
        ) : null}
      </div>
      {actions !== undefined ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
    {children}
  </section>
)
