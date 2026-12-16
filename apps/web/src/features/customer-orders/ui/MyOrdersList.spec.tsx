import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { MyOrdersList } from './MyOrdersList'
import { jsonResponse, renderWithProviders, signIn, signOut, stubFetch, t } from './test-utils'

const ORDER = {
  id: 'order-1',
  orderNumber: 'DTJ-1',
  status: 'processing',
  createdAt: '2026-03-10T08:00:00.000Z',
  pharmacyName: 'Аптека Салом',
  totalAmountDiram: 12_550,
  itemsCount: 3,
}

beforeEach(signIn)
afterEach(() => {
  vi.unstubAllGlobals()
  signOut()
})

describe('MyOrdersList', () => {
  it('показывает скелетон, затем заказ с датой, суммой в сомони и статусом', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ data: [ORDER], meta: { pagination: { nextCursor: null, hasMore: false, limit: 20 } } })))
    renderWithProviders(<MyOrdersList />)

    expect(screen.getByTestId('my-orders-loading')).toBeInTheDocument()
    const row = await screen.findByTestId('my-order-row')
    expect(row).toHaveTextContent('DTJ-1')
    expect(row).toHaveTextContent('10.03.2026')
    expect(row).toHaveTextContent('Аптека Салом')
    expect(row).toHaveTextContent('125.50')
    expect(screen.getByTestId('order-status-badge')).toHaveAttribute('data-status', 'processing')
    expect(row.querySelector('a')).toHaveAttribute('href', '/orders/order-1')
    expect(screen.queryByTestId('my-orders-load-more')).not.toBeInTheDocument()
  })

  it('пустой список — EmptyState', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ data: [], meta: { pagination: { nextCursor: null, hasMore: false, limit: 20 } } })))
    renderWithProviders(<MyOrdersList />)
    expect(await screen.findByTestId('my-orders-empty')).toHaveTextContent(t('ux.empty.orders'))
  })

  it('ошибка — ErrorState с повтором', async () => {
    let calls = 0
    stubFetch(() => {
      calls += 1
      return Promise.resolve(calls === 1 ? jsonResponse({ error: { code: 'INTERNAL_ERROR' } }, 500) : jsonResponse({ data: [ORDER] }))
    })
    renderWithProviders(<MyOrdersList />)
    expect(await screen.findByTestId('my-orders-error')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: t('ux.action.retry') }))
    expect(await screen.findByTestId('my-order-row')).toBeInTheDocument()
  })

  it('«Показать ещё» запрашивает следующую страницу по курсору', async () => {
    const fetchMock = stubFetch((url) =>
      Promise.resolve(
        url.includes('cursor=abc')
          ? jsonResponse({ data: [{ ...ORDER, id: 'order-2', orderNumber: 'DTJ-2' }], meta: { pagination: { nextCursor: null, hasMore: false, limit: 20 } } })
          : jsonResponse({ data: [ORDER], meta: { pagination: { nextCursor: 'abc', hasMore: true, limit: 20 } } }),
      ),
    )
    renderWithProviders(<MyOrdersList />)
    fireEvent.click(await screen.findByTestId('my-orders-load-more'))
    await waitFor(() => { expect(screen.getAllByTestId('my-order-row')).toHaveLength(2) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
