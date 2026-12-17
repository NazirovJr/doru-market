import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { jsonResponse, renderWithProviders, signIn, signOut, stubFetch, t } from '@/features/customer-orders/ui/test-utils'
import OrdersPage from './orders-page'

afterEach(() => {
  vi.unstubAllGlobals()
  signOut()
})

describe('OrdersPage', () => {
  it('гость видит приглашение войти и не ходит в сеть', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<OrdersPage />, ['/orders'])
    expect(screen.getByTestId('orders-unauthenticated')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('покупатель видит заголовок и свой заказ', async () => {
    signIn()
    stubFetch(() =>
      Promise.resolve(
        jsonResponse({
          data: [{ id: 'o1', orderNumber: 'DTJ-9', status: 'delivered', createdAt: '2026-03-10T08:00:00.000Z', pharmacyName: null, totalAmountDiram: 100, itemsCount: 1 }],
        }),
      ),
    )
    renderWithProviders(<OrdersPage />, ['/orders'])
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('customer.orders.list.title'))
    expect(await screen.findByTestId('my-order-row')).toHaveTextContent('DTJ-9')
  })
})
