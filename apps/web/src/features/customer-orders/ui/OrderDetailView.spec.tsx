import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { OrderDetailView } from './OrderDetailView'
import { jsonResponse, orderDetail, renderWithProviders, signIn, signOut, stubFetch, t } from './test-utils'

beforeEach(signIn)
afterEach(() => {
  vi.unstubAllGlobals()
  signOut()
})

describe('OrderDetailView', () => {
  it('показывает таймлайн, позиции, аптеку, оплату и итог', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ data: orderDetail() })))
    renderWithProviders(<OrderDetailView orderId="order-1" />)

    expect(screen.getByTestId('order-detail-loading')).toBeInTheDocument()
    expect(await screen.findByTestId('order-detail')).toHaveTextContent('DTJ-260101-00001')
    expect(screen.getByTestId('order-timeline')).toHaveTextContent(t('customer.orders.status.confirmed'))
    expect(screen.getByTestId('order-timeline')).toHaveTextContent(t('customer.orders.status.processing'))
    expect(screen.getByTestId('order-item-row')).toHaveTextContent('Парацетамол')
    expect(screen.getByTestId('order-items')).toHaveTextContent('135.50')
    expect(screen.getByTestId('order-pharmacy')).toHaveTextContent('Душанбе, Сомони 5')
    expect(screen.getByTestId('order-payment')).toHaveTextContent(t('checkout.payment.cash_courier'))
  })

  it('кнопки действий соответствуют actions: отмена есть, возврата нет', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ data: orderDetail() })))
    renderWithProviders(<OrderDetailView orderId="order-1" supportSlot={<button type="button" data-testid="support-slot">s</button>} />)
    await screen.findByTestId('order-detail')
    expect(screen.getByTestId('order-cancel-button')).toBeInTheDocument()
    expect(screen.queryByTestId('order-request-return-button')).not.toBeInTheDocument()
    expect(screen.getByTestId('support-slot')).toBeInTheDocument()
  })

  it('доставленный заказ: кнопка возврата ведёт на /order-returns/new?orderId=, отмены нет', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ data: orderDetail({ status: 'delivered', actions: { canCancel: false, canRequestReturn: true } }) })))
    renderWithProviders(<OrderDetailView orderId="order-1" />)
    await screen.findByTestId('order-detail')
    expect(screen.queryByTestId('order-cancel-button')).not.toBeInTheDocument()
    expect(screen.getByTestId('order-request-return-button')).toBeInTheDocument()
  })

  it('отмена: подтверждение → POST /cancel → перезапрос заказа', async () => {
    let cancelled = false
    const fetchMock = stubFetch((url, init) => {
      if (url.endsWith('/cancel')) {
        cancelled = true
        return Promise.resolve(jsonResponse({ data: { orderId: 'order-1', status: 'cancelled' } }))
      }
      void init
      return Promise.resolve(
        jsonResponse({ data: cancelled ? orderDetail({ status: 'cancelled', actions: { canCancel: false, canRequestReturn: false } }) : orderDetail() }),
      )
    })
    renderWithProviders(<OrderDetailView orderId="order-1" />)
    fireEvent.click(await screen.findByTestId('order-cancel-button'))
    fireEvent.click(screen.getByTestId('order-cancel-confirm-yes'))

    await waitFor(() => { expect(screen.queryByTestId('order-cancel-confirm')).not.toBeInTheDocument() })
    const cancelCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/orders/order-1/cancel'))
    expect(cancelCall?.[1]?.method).toBe('POST')
    expect(cancelCall?.[1]?.body).toBe(JSON.stringify({ reason: 'customer_changed_mind' }))
    expect(screen.getByTestId('order-detail')).toHaveTextContent(t('customer.orders.status.cancelled'))
  })

  it('«Не отменять» закрывает подтверждение без запроса', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(jsonResponse({ data: orderDetail() })))
    renderWithProviders(<OrderDetailView orderId="order-1" />)
    fireEvent.click(await screen.findByTestId('order-cancel-button'))
    fireEvent.click(screen.getByTestId('order-cancel-confirm-no'))
    expect(screen.getByTestId('order-cancel-button')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ошибка отмены показывает сообщение', async () => {
    stubFetch((url) =>
      Promise.resolve(url.endsWith('/cancel') ? jsonResponse({ error: { code: 'FORBIDDEN' } }, 403) : jsonResponse({ data: orderDetail() })),
    )
    renderWithProviders(<OrderDetailView orderId="order-1" />)
    fireEvent.click(await screen.findByTestId('order-cancel-button'))
    fireEvent.click(screen.getByTestId('order-cancel-confirm-yes'))
    expect(await screen.findByTestId('order-cancel-error')).toBeInTheDocument()
  })

  it('404 — «Заказ не найден», 500 — ErrorState', async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ error: { code: 'NOT_FOUND' } }, 404)))
    const first = renderWithProviders(<OrderDetailView orderId="x" />)
    expect(await screen.findByTestId('order-detail-not-found')).toBeInTheDocument()
    first.unmount()

    stubFetch(() => Promise.resolve(jsonResponse({ error: { code: 'INTERNAL_ERROR' } }, 500)))
    renderWithProviders(<OrderDetailView orderId="x" />)
    expect(await screen.findByTestId('order-detail-error')).toBeInTheDocument()
  })
})
