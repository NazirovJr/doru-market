import type { ReactElement, ReactNode } from 'react'

export interface DataTableColumn<TRow> {
  readonly key: string
  /** Переведённый заголовок колонки. */
  readonly header: string
  readonly render: (row: TRow, index: number) => ReactNode
  /** `end` — числовые колонки и действия. */
  readonly align?: 'start' | 'end'
}

export interface DataTableProps<TRow> {
  readonly columns: readonly DataTableColumn<TRow>[]
  readonly rows: readonly TRow[]
  readonly getRowKey: (row: TRow, index: number) => string
  readonly ariaLabel: string
  readonly rowTestId?: string
}

/**
 * Единая таблица данных админки. Горизонтальная прокрутка — на обёртке, а не на странице, поэтому
 * на 390px таблица не раздвигает вёрстку. Постраничные списки с «Показать ещё» используют
 * `CursorTable` из `@dorutj/ui`, у которого тот же внешний вид.
 */
export const DataTable = <TRow,>({ columns, rows, getRowKey, ariaLabel, rowTestId }: DataTableProps<TRow>): ReactElement => (
  <div className="overflow-x-auto rounded-card border border-line bg-surface">
    <table className="w-full border-collapse text-left text-sm text-ink" aria-label={ariaLabel}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              className={`whitespace-nowrap border-b border-line px-4 py-3 font-medium text-ink-muted ${column.align === 'end' ? 'text-right' : ''}`}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={getRowKey(row, index)} data-testid={rowTestId} className="border-b border-line last:border-b-0">
            {columns.map((column) => (
              <td key={column.key} className={`px-4 py-3 align-top ${column.align === 'end' ? 'text-right' : ''}`}>
                {column.render(row, index)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
