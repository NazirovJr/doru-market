/** Общие помощники specs «Мои заказы»: провайдеры, вход в аккаунт, заглушка fetch. */
import type { ReactElement } from 'react'
import { render, type RenderResult } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi } from 'vitest'
import type { CustomerOrderDetailDto } from '@dorutj/contracts'
import { useT } from '@dorutj/i18n'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'

/** Локаль по умолчанию в `LocaleProvider` — `tj`; ожидаемые подписи берём из того же словаря. */
export const { t } = useT('tj')

export function renderWithProviders(
  ui: ReactElement,
  initialEntries: readonly string[] = ['/'],
  path = '*',
): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[...initialEntries]}>
          <Routes>
            <Route path={path} element={ui} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  )
}

export function signIn(): void {
  useAuthStore.setState({
    accessToken: 'test-token',
    user: { id: 'customer-1', role: 'customer', tenantId: 'tenant-1', phoneNumber: null, fullName: null },
  })
}

export function signOut(): void {
  useAuthStore.setState({ accessToken: null, user: null })
}

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

export function stubFetch(impl: FetchImpl): ReturnType<typeof vi.fn<FetchImpl>> {
  const mock = vi.fn<FetchImpl>(impl)
  vi.stubGlobal('fetch', mock)
  return mock
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function orderDetail(overrides: Partial<CustomerOrderDetailDto> = {}): CustomerOrderDetailDto {
  return {
    id: 'order-1',
    orderNumber: 'DTJ-260101-00001',
    status: 'processing',
    createdAt: '2026-03-10T08:00:00.000Z',
    paymentMethod: 'cash_courier',
    itemsTotalDiram: 12_050,
    deliveryFeeDiram: 1_500,
    totalAmountDiram: 13_550,
    deliveryAddress: 'Душанбе, Рудаки 1',
    cancelReason: null,
    pharmacy: { id: 'ph-1', name: 'Аптека Салом', address: 'Душанбе, Сомони 5', phone: '+992900000001' },
    items: [
      {
        id: 'i-1',
        medicineId: 'm-1',
        medicineName: 'Парацетамол',
        quantity: 2,
        unitPriceDiram: 6_025,
        totalPriceDiram: 12_050,
      },
    ],
    statusHistory: [
      { status: 'confirmed', at: '2026-03-10T08:00:00.000Z' },
      { status: 'processing', at: '2026-03-10T08:10:00.000Z' },
    ],
    actions: { canCancel: true, canRequestReturn: false },
    ...overrides,
  }
}
