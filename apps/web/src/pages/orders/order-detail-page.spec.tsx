import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { jsonResponse, orderDetail, renderWithProviders, signIn, signOut, stubFetch } from '@/features/customer-orders/ui/test-utils'
import OrderDetailPage from './order-detail-page'

afterEach(() => {
  vi.unstubAllGlobals()
  signOut()
})

describe('OrderDetailPage', () => {
  it('гость — приглашение войти', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithProviders(<OrderDetailPage />, ['/orders/order-1'], '/orders/:id')
    expect(screen.getByTestId('orders-unauthenticated')).toBeInTheDocument()
  })

  it('загружает заказ по id из маршрута и показывает кнопку поддержки с orderId', async () => {
    signIn()
    const fetchMock = stubFetch(() => Promise.resolve(jsonResponse({ data: orderDetail() })))
    renderWithProviders(<OrderDetailPage />, ['/orders/order-1'], '/orders/:id')
    expect(await screen.findByTestId('order-detail')).toBeInTheDocument()
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/api/v1/orders/mine/order-1')
    expect(screen.getByTestId('contact-support-button')).toBeInTheDocument()
  })
})
