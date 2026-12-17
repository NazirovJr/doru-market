import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DataTable, type DataTableColumn } from './data-table'

interface Row {
  readonly id: string
  readonly name: string
}

const COLUMNS: readonly DataTableColumn<Row>[] = [
  { key: 'id', header: 'ID', render: (row) => row.id },
  { key: 'name', header: 'Название', render: (row) => row.name },
]
const ITEMS: readonly Row[] = [
  { id: 'a', name: 'Аспирин' },
  { id: 'b', name: 'Анальгин' },
]

describe('DataTable', () => {
  it('рендерит заголовки колонок и строки', () => {
    render(<DataTable columns={COLUMNS} items={ITEMS} getItemKey={(row) => row.id} aria-label="Список" />)
    expect(screen.getByRole('table', { name: 'Список' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Название' })).toBeInTheDocument()
    expect(screen.getByText('Анальгин')).toBeInTheDocument()
  })

  it('обёртка прокручивается по горизонтали и несёт тени прокрутки', () => {
    const { container } = render(
      <DataTable columns={COLUMNS} items={ITEMS} getItemKey={(row) => row.id} aria-label="Список" />,
    )
    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper.style.overflowX).toBe('auto')
    expect(wrapper.getAttribute('style')).toContain('radial-gradient')
  })

  it('вызывает обработчик клика только у интерактивных строк', () => {
    const onClick = vi.fn()
    render(
      <DataTable
        columns={COLUMNS}
        items={ITEMS}
        getItemKey={(row) => row.id}
        getRowProps={(row) => ({ 'data-testid': `row-${row.id}` })}
        getRowClickHandler={(row) => (row.id === 'a' ? onClick : undefined)}
      />,
    )
    fireEvent.click(screen.getByTestId('row-a'))
    fireEvent.click(screen.getByTestId('row-b'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('рисует строку-деталь только когда renderRowDetail вернул контент', () => {
    render(
      <DataTable
        columns={COLUMNS}
        items={ITEMS}
        getItemKey={(row) => row.id}
        renderRowDetail={(row) => (row.id === 'a' ? <span>детали a</span> : null)}
      />,
    )
    expect(screen.getByText('детали a')).toBeInTheDocument()
    expect(screen.queryByText('детали b')).not.toBeInTheDocument()
  })
})
