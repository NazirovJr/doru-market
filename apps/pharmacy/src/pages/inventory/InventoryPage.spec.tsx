import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@dorutj/ui'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import InventoryPage from './InventoryPage'

function stubFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }))),
  )
}

type FetchImpl = (input: string) => Promise<Response>

/** Сетевой pharmacy_admin: `GET /pharmacy-accounts?scope=own` отдаёт две аптеки, `GET /inventory` — пустую страницу. */
function stubChainFetch(): ReturnType<typeof vi.fn<FetchImpl>> {
  const fetchMock = vi.fn<FetchImpl>((url) => {
    const body = url.includes('/pharmacy-accounts')
      ? {
          data: [
            {
              id: 'ph-1',
              chainId: 'chain-1',
              chainName: 'Сеть',
              name: 'Аптека Центр',
              status: 'active',
              licenseExpiryDate: null,
            },
            {
              id: 'ph-2',
              chainId: 'chain-1',
              chainName: 'Сеть',
              name: 'Аптека Юг',
              status: 'active',
              licenseExpiryDate: null,
            },
          ],
        }
      : { data: [], meta: { pagination: { nextCursor: null, hasMore: false, limit: 50 } } }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function inventoryListCalls(fetchMock: ReturnType<typeof vi.fn<FetchImpl>>): string[] {
  return fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes('/api/v1/inventory?'))
}

function renderPage(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider closeButtonLabel="Закрыть">
          <InventoryPage />
        </ToastProvider>
      </QueryClientProvider>
    </LocaleProvider>,
  )
}

beforeEach(() => {
  useAuthStore.setState({
    accessToken: 'tok',
    refreshToken: 'ref',
    user: { id: 'u1', role: 'pharmacy_admin', tenantId: 't1', phoneNumber: null, fullName: null },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null })
})

/** DTJ-167 «Что сделать» п.5: переключатель вкладок «Точечное редактирование» / «Массовое редактирование». */
describe('<InventoryPage /> (DTJ-167/DTJ-168)', () => {
  it('по умолчанию открыта вкладка «Точечное редактирование» — форма видна', async () => {
    stubFetch()
    renderPage()
    expect(await screen.findByTestId('point-edit-form')).toBeInTheDocument()
    expect(screen.queryByTestId('inventory-bulk-edit-panel')).not.toBeInTheDocument()
  })

  it('переключение на «Массовое редактирование» — панель DTJ-168 (импорт + сетка) видна, форма точечного ввода скрыта', async () => {
    stubFetch()
    renderPage()
    await screen.findByTestId('point-edit-form')
    // `Tabs` (packages/ui) не принимает per-tab `data-testid` — клик по доступному имени таба (tj — дефолт локали).
    fireEvent.click(screen.getByRole('tab', { name: 'Таҳрири умумӣ' }))
    expect(screen.getByTestId('inventory-bulk-edit-panel')).toBeInTheDocument()
    expect(screen.getByTestId('excel-import-dropzone')).toBeInTheDocument()
    expect(screen.getByTestId('bulk-edit-grid')).toBeInTheDocument()
    expect(screen.queryByTestId('bulk-grid-readonly-hint')).not.toBeInTheDocument()
    expect(screen.queryByTestId('point-edit-form')).not.toBeInTheDocument()
  })

  it('фармацевт видит только список остатков: без вкладок и формы ввода, с пояснением', () => {
    useAuthStore.setState({
      accessToken: 'tok',
      refreshToken: 'ref',
      user: { id: 'u2', role: 'pharmacist', tenantId: 't1', phoneNumber: null, fullName: null },
    })
    stubFetch()
    renderPage()
    expect(screen.getByTestId('inventory-readonly-page')).toBeInTheDocument()
    expect(screen.getByTestId('inventory-readonly-note')).toBeInTheDocument()
    expect(screen.getByTestId('bulk-edit-grid')).toBeInTheDocument()
    expect(screen.queryByTestId('point-edit-form')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })
})

/** Сетевой pharmacy_admin (токен без pharmacyId): аптеку выбирают в общем пикере, до выбора — подсказка, не ошибка API. */
describe('<InventoryPage /> — сетевой pharmacy_admin (выбор аптеки)', () => {
  it('до выбора аптеки: пикер и подсказка вместо формы, GET /inventory не вызывается', async () => {
    const fetchMock = stubChainFetch()
    renderPage()

    expect(await screen.findByTestId('inventory-pharmacy-picker')).toBeInTheDocument()
    expect(screen.getByTestId('inventory-pharmacy-scope-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('point-edit-form')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Таҳрири умумӣ' }))
    expect(screen.queryByTestId('bulk-edit-grid')).not.toBeInTheDocument()
    expect(inventoryListCalls(fetchMock)).toHaveLength(0)
  })

  it('после выбора аптеки: форма видна, сетка массового редактирования запрашивает GET /inventory?pharmacyId=', async () => {
    const fetchMock = stubChainFetch()
    renderPage()
    await screen.findByTestId('inventory-pharmacy-picker')

    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Аптека Юг' }))

    expect(await screen.findByTestId('point-edit-form')).toBeInTheDocument()
    expect(screen.queryByTestId('inventory-pharmacy-scope-hint')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Таҳрири умумӣ' }))
    await waitFor(() => {
      expect(inventoryListCalls(fetchMock).length).toBeGreaterThan(0)
    })
    expect(inventoryListCalls(fetchMock).every((url) => url.includes('pharmacyId=ph-2'))).toBe(true)
  })

  it('аптека-привязанный pharmacy_admin (список сети пуст): пикера нет, GET /inventory без pharmacyId', async () => {
    const fetchMock = vi.fn<FetchImpl>((url) =>
      Promise.resolve(
        url.includes('/pharmacy-accounts')
          ? new Response(JSON.stringify({ error: { code: 'CROSS_TENANT_ACCESS_DENIED', message: 'x' } }), {
              status: 403,
            })
          : new Response(
              JSON.stringify({
                data: [],
                meta: { pagination: { nextCursor: null, hasMore: false, limit: 50 } },
              }),
              { status: 200 },
            ),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    expect(await screen.findByTestId('point-edit-form')).toBeInTheDocument()
    expect(screen.queryByTestId('inventory-pharmacy-picker')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Таҳрири умумӣ' }))
    await waitFor(() => {
      expect(inventoryListCalls(fetchMock).length).toBeGreaterThan(0)
    })
    expect(inventoryListCalls(fetchMock).every((url) => !url.includes('pharmacyId'))).toBe(true)
  })
})
