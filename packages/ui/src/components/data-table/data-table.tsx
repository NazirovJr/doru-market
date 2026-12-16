/**
 * `DataTable` — единая презентационная таблица кабинетов: токены вместо Tailwind-утилит, горизонтальная
 * прокрутка внутри рамки на узких экранах (страница не раздвигается), опциональная раскрываемая
 * строка-деталь и клик по строке. Не владеет данными и пагинацией — для курсорной пагинации с
 * кнопкой «Загрузить ещё» есть `CursorTable`; здесь потребитель кладёт кнопку сам.
 */
import { Fragment, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { SCROLL_SHADOW_STYLE } from '../internal/scroll-shadow'

export interface DataTableColumn<TItem> {
  readonly key: string
  /** Текст заголовка — переводится потребителем (i18n). Пустая строка — служебная колонка без заголовка. */
  readonly header: string
  readonly render: (item: TItem) => ReactNode
}

export interface DataTableRowProps {
  readonly 'data-testid'?: string
  readonly 'data-row-id'?: string
}

export interface DataTableProps<TItem> {
  readonly columns: readonly DataTableColumn<TItem>[]
  readonly items: readonly TItem[]
  readonly getItemKey: (item: TItem) => string
  readonly 'aria-label'?: string
  readonly 'data-testid'?: string
  /** Минимальная ширина таблицы в px: уже неё включается горизонтальная прокрутка. По умолчанию — по содержимому. */
  readonly minWidthPx?: number
  /** Атрибуты строки (например, `data-testid`) — единственный способ адресовать строку в тестах. */
  readonly getRowProps?: (item: TItem) => DataTableRowProps
  /** Клик по строке; `undefined` для конкретной строки — строка не интерактивна. */
  readonly getRowClickHandler?: (item: TItem) => (() => void) | undefined
  /** Строка-деталь под строкой данных на всю ширину; `null` — деталей нет. */
  readonly renderRowDetail?: (item: TItem) => ReactNode
}

const WRAPPER_STYLE: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  border: '1px solid var(--brand-border)',
  borderRadius: 'var(--radius-md)',
  ...SCROLL_SHADOW_STYLE,
}

const TABLE_STYLE: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontFamily: 'var(--brand-font-family)',
  fontSize: 'var(--font-size-sm)',
  color: 'var(--brand-text)',
}

const TH_STYLE: CSSProperties = {
  textAlign: 'left',
  padding: 'var(--space-3) var(--space-3)',
  borderBottom: '1px solid var(--brand-border)',
  color: 'var(--brand-text-muted)',
  fontWeight: 'var(--font-weight-medium)',
  whiteSpace: 'nowrap',
}

const TD_STYLE: CSSProperties = {
  padding: 'var(--space-2) var(--space-3)',
  borderBottom: '1px solid var(--brand-border)',
  verticalAlign: 'middle',
}

export const DataTable = <TItem,>({
  columns,
  items,
  getItemKey,
  'aria-label': ariaLabel,
  'data-testid': testId,
  minWidthPx,
  getRowProps,
  getRowClickHandler,
  renderRowDetail,
}: DataTableProps<TItem>): ReactElement => (
  <div style={WRAPPER_STYLE}>
    <table
      style={minWidthPx === undefined ? TABLE_STYLE : { ...TABLE_STYLE, minWidth: `${String(minWidthPx)}px` }}
      aria-label={ariaLabel}
      data-testid={testId}
    >
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key} scope="col" style={TH_STYLE}>
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const onClick = getRowClickHandler?.(item)
          const detail = renderRowDetail?.(item) ?? null
          return (
            <Fragment key={getItemKey(item)}>
              <tr
                {...getRowProps?.(item)}
                onClick={onClick}
                style={onClick === undefined ? undefined : { cursor: 'pointer' }}
              >
                {columns.map((column) => (
                  <td key={column.key} style={TD_STYLE}>
                    {column.render(item)}
                  </td>
                ))}
              </tr>
              {detail === null ? null : (
                <tr>
                  <td colSpan={columns.length} style={TD_STYLE}>
                    {detail}
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  </div>
)
