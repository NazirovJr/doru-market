import { SCROLL_SHADOW_STYLE } from '@dorutj/ui'
import { Fragment, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'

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
  /** Клик по строке (раскрытие деталей); делает строку кликабельной и доступной с клавиатуры. */
  readonly onRowClick?: (row: TRow, index: number) => void
  /** Содержимое раскрытой строки под данными; `null` — строка свёрнута. */
  readonly renderExpanded?: (row: TRow, index: number) => ReactNode
  readonly expandedTestId?: string
}

/**
 * Единая таблица данных админки. Горизонтальная прокрутка — на обёртке, а не на странице, поэтому
 * на 390px таблица не раздвигает вёрстку, а тени у краёв показывают, что есть что прокручивать. Постраничные списки с «Показать ещё» используют
 * `CursorTable` из `@dorutj/ui`, у которого тот же внешний вид.
 */
export const DataTable = <TRow,>({
  columns,
  rows,
  getRowKey,
  ariaLabel,
  rowTestId,
  onRowClick,
  renderExpanded,
  expandedTestId,
}: DataTableProps<TRow>): ReactElement => (
  <div className="rounded-card border border-line" style={SCROLL_SHADOW_STYLE}>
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
        {rows.map((row, index) => {
          const expanded = renderExpanded?.(row, index)
          const hasExpanded = expanded !== undefined && expanded !== null
          return (
            <Fragment key={getRowKey(row, index)}>
              <tr
                data-testid={rowTestId}
                className={`border-b border-line last:border-b-0 ${onRowClick !== undefined ? 'cursor-pointer hover:bg-page' : ''}`}
                {...(onRowClick !== undefined && {
                  tabIndex: 0,
                  'aria-expanded': hasExpanded,
                  onClick: () => {
                    onRowClick(row, index)
                  },
                  onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onRowClick(row, index)
                    }
                  },
                })}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-3 align-top ${column.align === 'end' ? 'text-right' : ''}`}
                  >
                    {column.render(row, index)}
                  </td>
                ))}
              </tr>
              {hasExpanded ? (
                <tr data-testid={expandedTestId} className="border-b border-line bg-page">
                  <td colSpan={columns.length} className="px-4 py-3">
                    {expanded}
                  </td>
                </tr>
              ) : null}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  </div>
)
