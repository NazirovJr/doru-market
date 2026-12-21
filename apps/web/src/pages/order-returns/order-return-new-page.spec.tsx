import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { jsonResponse, orderDetail, renderWithProviders, signIn, signOut, stubFetch, t } from '@/features/customer-orders/ui/test-utils'
import OrderReturnNewPage from './order-return-new-page'

afterEach(() => {
  vi.unstubAllGlobals()
  signOut()
})

const DELIVERED = orderDetail({ status: 'delivered', actions: { canCancel: false, canRequestReturn: true } })

describe('OrderReturnNewPage', () => {
  it('без orderId — сообщение, сеть не используется', () => {
    signIn()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<OrderReturnNewPage />, ['/order-returns/new'])
    expect(screen.getByTestId('order-return-missing-order')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('гость — приглашение войти', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithProviders(<OrderReturnNewPage />, ['/order-returns/new?orderId=order-1'])
    expect(screen.getByTestId('orders-unauthenticated')).toBeInTheDocument()
  })

  it('доставленный заказ — форма возврата, после отправки сообщение об успехе', async () => {
    signIn()
    stubFetch((url) =>
      Promise.resolve(
        url.includes('/order-returns')
          ? jsonResponse({ data: { kind: 'return_created', orderReturn: { id: 'r1', status: 'return_requested' } } })
          : jsonResponse({ data: DELIVERED }),
      ),
    )
    renderWithProviders(<OrderReturnNewPage />, ['/order-returns/new?orderId=order-1'])
    fireEvent.click(await screen.findByTestId('request-return-submit'))
    expect(await screen.findByTestId('order-return-submitted')).toBeInTheDocument()
  })

  it('ошибка загрузки заказа — ErrorState', async () => {
    signIn()
    stubFetch(() => Promise.resolve(jsonResponse({ error: { code: 'NOT_FOUND' } }, 404)))
    renderWithProviders(<OrderReturnNewPage />, ['/order-returns/new?orderId=order-1'])
    expect(await screen.findByRole('button', { name: t('ux.action.retry') })).toBeInTheDocument()
  })
})
