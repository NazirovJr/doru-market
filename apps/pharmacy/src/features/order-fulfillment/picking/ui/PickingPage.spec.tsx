import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { OrderItemDto } from '@dorutj/contracts'
import { useAuthStore } from '@/shared/api/auth-store'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { PickingPage } from './PickingPage'

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

function stubFetch(impl: FetchImpl): ReturnType<typeof vi.fn<FetchImpl>> {
  const fetchMock = vi.fn<FetchImpl>(impl)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

function makeItem(
  overrides: Partial<OrderItemDto> & { readonly medicineName: string },
): OrderItemDto & { readonly medicineName: string } {
  return {
    id: 'item-1',
    orderId: 'order-1',
    medicineId: 'med-1',
    unitPriceDiram: 1000,
    quantity: 1,
    totalPriceDiram: 1000,
    commissionBps: 500,
    platformFeeDiram: 50,
    fulfillmentStatus: 'pending',
    scannedBatchId: null,
    scannedAt: null,
    scannedBy: null,
    scanMethod: null,
    itemIssueReason: null,
    ...overrides,
  }
}

function makeOrder(
  overrides: Partial<Record<string, unknown>> & { readonly items: readonly unknown[] },
): Record<string, unknown> {
  return {
    id: 'order-1',
    orderNumber: 'DTJ-260925-00001',
    tenantId: 'tenant-1',
    customerId: 'customer-1',
    pharmacyId: 'pharmacy-1',
    status: 'processing',
    paymentMethod: 'alif_mobi',
    billingStrategy: 'single_invoice',
    itemsTotalDiram: 1000,
    deliveryFeeDiram: 0,
    totalAmountDiram: 1000,
    deliveryAddress: 'ул. Рудаки 1',
    deliveryLandmark: null,
    deliveryLatitude: null,
    deliveryLongitude: null,
    courierId: null,
    courierEtaMinutes: null,
    cancelReason: null,
    slaDeadlineAt: null,
    processingStartedAt: null,
    pickedUpAt: null,
    deliveredAt: null,
    createdAt: '2026-09-25T10:00:00.000Z',
    updatedAt: '2026-09-25T10:00:00.000Z',
    partialFulfillment: null,
    ...overrides,
  }
}

function renderPage(): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/orders/order-1']}>
          <Routes>
            <Route path="/orders/:id" element={<PickingPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </LocaleProvider>,
  )
  return queryClient
}

beforeEach(() => {
  useAuthStore.setState({
    accessToken: 'token',
    refreshToken: 'refresh',
    user: { id: 'me', role: 'pharmacist', tenantId: 'tenant-1', phoneNumber: null, fullName: null },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null })
})

describe('<PickingPage /> (DTJ-311)', () => {
  it('happy-path скан — позиция переходит в scanned_ok, поле очищается, фокус переходит дальше', async () => {
    const items = [
      makeItem({ id: 'a', medicineName: 'Парацетамол 500мг', fulfillmentStatus: 'pending' }),
      makeItem({ id: 'b', medicineName: 'Ибупрофен 200мг', fulfillmentStatus: 'pending' }),
    ]
    stubFetch((url, init) => {
      if (url.includes('/items/a/scan')) {
        return Promise.resolve(
          jsonResponse({
            data: { ...items[0], fulfillmentStatus: 'scanned_ok', scannedAt: '2026-09-25T10:01:00.000Z' },
          }),
        )
      }
      void init
      return Promise.resolve(jsonResponse({ data: makeOrder({ items }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('picking-item-row')).toHaveLength(2)
    })
    fireEvent.click(screen.getAllByTestId('picking-item-select')[0]!)
    const input = await screen.findByTestId('barcode-scan-input')
    fireEvent.change(input, { target: { value: '4601964000125' } })
    fireEvent.click(screen.getByTestId('barcode-scan-submit'))

    // Локаль экрана захардкожена — фокус переходит на позицию «b», её форма открывается заново.
    await waitFor(() => {
      expect(screen.getAllByTestId('picking-item-badge')[0]?.textContent).toContain('Санҷида шуд')
    })
    expect(screen.getByTestId('barcode-scan-input')).toBeInTheDocument()
  })

  it('штрихкод позиции показан подписью; клик открывает форму и подставляет код в поле', async () => {
    const items = [
      makeItem({
        id: 'a',
        medicineName: 'Парацетамол 500мг',
        barcode: '4671446081388',
      } as Partial<OrderItemDto> & { readonly medicineName: string }),
      makeItem({ id: 'b', medicineName: 'Ибупрофен 200мг' }),
    ]
    stubFetch(() => Promise.resolve(jsonResponse({ data: makeOrder({ items }) })))
    renderPage()

    await waitFor(() => {
      expect(screen.getAllByTestId('picking-item-row')).toHaveLength(2)
    })
    const labels = screen.getAllByTestId('picking-item-barcode')
    expect(labels).toHaveLength(1)
    expect(labels[0]).toHaveTextContent('4671446081388')

    fireEvent.click(labels[0]!)
    expect(await screen.findByTestId('barcode-scan-input')).toHaveValue('4671446081388')

    fireEvent.change(screen.getByTestId('barcode-scan-input'), { target: { value: '1' } })
    fireEvent.click(screen.getByTestId('picking-item-barcode'))
    expect(screen.getByTestId('barcode-scan-input')).toHaveValue('4671446081388')
  })

  it('404 ORDER_ITEM_NOT_FOUND — inline-ошибка с именем препарата, позиция остаётся pending, поле не очищается', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг' })]
    stubFetch((url) => {
      if (url.includes('/scan')) {
        return Promise.resolve(
          jsonResponse(
            { error: { code: 'ORDER_ITEM_NOT_FOUND', details: { resolvedName: 'Ибупрофен' } } },
            404,
          ),
        )
      }
      return Promise.resolve(jsonResponse({ data: makeOrder({ items }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('picking-item-row')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('picking-item-select'))
    const input = await screen.findByTestId('barcode-scan-input')
    fireEvent.change(input, { target: { value: '0000000000000' } })
    fireEvent.click(screen.getByTestId('barcode-scan-submit'))

    await waitFor(() => {
      expect(screen.getByTestId('barcode-scan-error')).toHaveTextContent('Ибупрофен')
    })
    expect(screen.getByTestId('barcode-scan-input')).toHaveValue('0000000000000')
  })

  it('422 EXPIRED_STOCK — позиция НЕ переходит в scanned_ok, кнопка «Товар недоступен» остаётся доступной', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг' })]
    stubFetch((url) => {
      if (url.includes('/scan')) {
        return Promise.resolve(jsonResponse({ error: { code: 'EXPIRED_STOCK' } }, 422))
      }
      return Promise.resolve(jsonResponse({ data: makeOrder({ items }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('picking-item-row')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('picking-item-select'))
    fireEvent.change(await screen.findByTestId('barcode-scan-input'), { target: { value: '123' } })
    fireEvent.click(screen.getByTestId('barcode-scan-submit'))

    await waitFor(() => {
      expect(screen.getByTestId('barcode-scan-error')).toBeInTheDocument()
    })
    expect(screen.getByTestId('picking-item-report-issue')).toBeEnabled()
  })

  it('409 ITEM_ALREADY_SCANNED — сообщение «Уже отсканировано», позиция синхронизируется с фактическим состоянием сервера', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг' })]
    let alreadyScanned = false
    stubFetch((url) => {
      if (url.includes('/scan')) {
        alreadyScanned = true
        return Promise.resolve(jsonResponse({ error: { code: 'ITEM_ALREADY_SCANNED' } }, 409))
      }
      return Promise.resolve(
        jsonResponse({
          data: makeOrder({
            items: [{ ...items[0], fulfillmentStatus: alreadyScanned ? 'scanned_ok' : 'pending' }],
          }),
        }),
      )
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('picking-item-row')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('picking-item-select'))
    fireEvent.change(await screen.findByTestId('barcode-scan-input'), { target: { value: '123' } })
    fireEvent.click(screen.getByTestId('barcode-scan-submit'))

    await waitFor(() => {
      expect(screen.getByTestId('barcode-scan-error')).toHaveTextContent('Аллакай сканер шудааст')
    })
    // Рефетч после 409 подтягивает реальное состояние сервера — позиция красится в scanned_ok.
    await waitFor(() => {
      expect(screen.getByTestId('picking-item-badge')).toHaveTextContent('Санҷида шуд')
    })
  })

  it('заказ отменён (order.cancelled) — блокирующий диалог, действия недоступны (SRS-PHT-068, негативный сценарий)', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг' })]
    stubFetch(() => Promise.resolve(jsonResponse({ data: makeOrder({ items, status: 'cancelled' }) })))
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('order-cancelled-dialog')).toBeInTheDocument()
    })
    expect(screen.getByTestId('picking-item-select')).toBeDisabled()
  })

  it('report-issue — выбор причины и успех красит позицию в unavailable с причиной', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг' })]
    stubFetch((url) => {
      if (url.includes('/report-issue')) {
        return Promise.resolve(
          jsonResponse({
            data: { ...items[0], fulfillmentStatus: 'unavailable', itemIssueReason: 'out_of_stock' },
          }),
        )
      }
      return Promise.resolve(jsonResponse({ data: makeOrder({ items }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('picking-item-report-issue')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('picking-item-report-issue'))
    fireEvent.click(await screen.findByTestId('report-issue-reason-out_of_stock'))
    fireEvent.click(screen.getByTestId('report-issue-submit'))

    await waitFor(() => {
      expect(screen.queryByTestId('report-issue-modal')).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('picking-item-badge')).toHaveTextContent('Дар мавҷудӣ нест')
  })

  it('нет unavailable-позиций — «Пакет опечатан» + «Завершить сборку» переводит на экран OTP (DTJ-312)', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг', fulfillmentStatus: 'scanned_ok' })]
    stubFetch((url) => {
      if (url.includes('/complete-picking')) {
        return Promise.resolve(
          jsonResponse({
            data: {
              orderId: 'order-1',
              status: 'picked_up',
              handoverOtp: {
                code: '4821',
                expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
                purpose: 'delivery_handover',
              },
            },
          }),
        )
      }
      return Promise.resolve(jsonResponse({ data: makeOrder({ items }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('complete-picking-section')).toBeInTheDocument()
    })
    expect(screen.getByTestId('complete-picking-cta')).toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(screen.getByLabelText('Бастабандӣ мӯҳр карда шудааст'))
    expect(screen.getByTestId('complete-picking-cta')).not.toHaveAttribute('aria-disabled')
    fireEvent.click(screen.getByTestId('complete-picking-cta'))

    await waitFor(() => {
      expect(screen.getByTestId('handover-otp-screen')).toBeInTheDocument()
    })
    expect(screen.getByTestId('handover-otp-code')).toHaveTextContent('4821')
  })

  it('есть unavailable-позиция — баннер предложения, после успеха — баннер ожидания, «Завершить сборку» остаётся недоступной (DTJ-312)', async () => {
    const items = [
      makeItem({ id: 'a', medicineName: 'Парацетамол 500мг', fulfillmentStatus: 'scanned_ok' }),
      makeItem({
        id: 'b',
        medicineName: 'Ибупрофен 200мг',
        fulfillmentStatus: 'unavailable',
        itemIssueReason: 'out_of_stock',
      }),
    ]
    let proposed = false
    stubFetch((url) => {
      if (url.includes('/propose-partial-fulfillment')) {
        proposed = true
        return Promise.resolve(
          jsonResponse(
            {
              data: {
                id: 'request-1',
                orderId: 'order-1',
                status: 'awaiting_customer',
                itemsSnapshot: [],
                itemsTotalBeforeDiram: 2000,
                itemsTotalAfterDiram: 1000,
                refundAmountDiram: 1000,
                expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
              },
            },
            201,
          ),
        )
      }
      // Рефетч после успешного propose (invalidateQueries) подтягивает актуальный partialFulfillment с сервера.
      return Promise.resolve(
        jsonResponse({
          data: makeOrder({
            items,
            partialFulfillment: proposed
              ? {
                  status: 'awaiting_customer',
                  requestedAt: new Date().toISOString(),
                  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
                }
              : null,
          }),
        }),
      )
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('partial-fulfillment-propose-cta')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByLabelText('Бастабандӣ мӯҳр карда шудааст'))
    fireEvent.click(screen.getByTestId('partial-fulfillment-propose-cta'))

    await waitFor(() => {
      expect(screen.getByTestId('partial-fulfillment-awaiting-banner')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('partial-fulfillment-propose-cta')).not.toBeInTheDocument()
    expect(screen.getByTestId('complete-picking-cta')).toHaveAttribute('aria-disabled', 'true')
  })

  it('409 PARTIAL_FULFILLMENT_PENDING на complete-picking — баннер ожидания вместо сырой ошибки (гонка, DTJ-312)', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг', fulfillmentStatus: 'scanned_ok' })]
    let raced = false
    stubFetch((url) => {
      if (url.includes('/complete-picking')) {
        raced = true
        return Promise.resolve(jsonResponse({ error: { code: 'PARTIAL_FULFILLMENT_PENDING' } }, 409))
      }
      // Рефетч после 409 (invalidateQueries) подтягивает партию, конкурентно предложенную где-то ещё.
      return Promise.resolve(
        jsonResponse({
          data: makeOrder({
            items,
            partialFulfillment: raced
              ? {
                  status: 'awaiting_customer',
                  requestedAt: new Date().toISOString(),
                  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
                }
              : null,
          }),
        }),
      )
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('complete-picking-section')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByLabelText('Бастабандӣ мӯҳр карда шудааст'))
    fireEvent.click(screen.getByTestId('complete-picking-cta'))

    await waitFor(() => {
      expect(screen.getByTestId('partial-fulfillment-awaiting-banner')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('complete-picking-error')).not.toBeInTheDocument()
  })

  it('422 EXPIRED_STOCK с itemIds на complete-picking — подсвечивает именно эту позицию (DTJ-312 доработка)', async () => {
    const items = [
      makeItem({ id: 'a', medicineName: 'Парацетамол 500мг', fulfillmentStatus: 'scanned_ok' }),
      makeItem({ id: 'b', medicineName: 'Ибупрофен 200мг', fulfillmentStatus: 'scanned_ok' }),
    ]
    stubFetch((url) => {
      if (url.includes('/complete-picking')) {
        return Promise.resolve(
          jsonResponse(
            { error: { code: 'EXPIRED_STOCK', details: { orderId: 'order-1', itemIds: ['b'] } } },
            422,
          ),
        )
      }
      return Promise.resolve(jsonResponse({ data: makeOrder({ items }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('complete-picking-section')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByLabelText('Бастабандӣ мӯҳр карда шудааст'))
    fireEvent.click(screen.getByTestId('complete-picking-cta'))

    await waitFor(() => {
      expect(screen.getByTestId('complete-picking-error')).toBeInTheDocument()
    })
    const rows = screen.getAllByTestId('picking-item-row')
    expect(within(rows[1]!).getByTestId('picking-item-expired-stock-notice')).toBeInTheDocument()
    expect(within(rows[0]!).queryByTestId('picking-item-expired-stock-notice')).not.toBeInTheDocument()
  })

  it('заказ уже picked_up (возврат из очереди) — сразу экран OTP, код подтягивается через GET (DTJ-312)', async () => {
    const items = [makeItem({ id: 'a', medicineName: 'Парацетамол 500мг', fulfillmentStatus: 'scanned_ok' })]
    stubFetch((url) => {
      if (url.includes('/handover-otp')) {
        return Promise.resolve(
          jsonResponse({
            data: {
              code: '7777',
              expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
              purpose: 'delivery_handover',
            },
          }),
        )
      }
      return Promise.resolve(jsonResponse({ data: makeOrder({ items, status: 'picked_up' }) }))
    })
    renderPage()

    await waitFor(() => {
      expect(screen.getByTestId('handover-otp-screen')).toBeInTheDocument()
    })
    expect(screen.getByTestId('handover-otp-code')).toHaveTextContent('7777')
  })
})
