import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import { ExcelImportDropzone } from './ExcelImportDropzone'

function renderDropzone(pharmacyId: string | null = null): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <ExcelImportDropzone pharmacyId={pharmacyId} />
      </QueryClientProvider>
    </LocaleProvider>,
  )
}

// `FileDropzone` (packages/ui) владеет своим `<input type="file">` — фиксированный testid компонента.
function selectFile(): void {
  const file = new File(['a,b,c'], 'stock.csv', { type: 'text/csv' })
  const input = screen.getByTestId('dorutj-file-dropzone-input')
  fireEvent.change(input, { target: { files: [file] } })
}

/** По умолчанию — `GET /pharmacy-accounts?scope=own` (DTJ-441) отвечает пустым списком (аптека-привязанная роль). Тесты пикера переопределяют локально. */
function stubEmptyChainPharmacies(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }))),
  )
}

beforeEach(() => {
  useAuthStore.setState({
    accessToken: 'tok',
    refreshToken: 'ref',
    user: { id: 'u1', role: 'pharmacy_admin', tenantId: 't1', phoneNumber: null, fullName: null },
  })
  stubEmptyChainPharmacies()
})

afterEach(() => {
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null })
})

describe('<ExcelImportDropzone pharmacyId={pharmacyId} /> (DTJ-168)', () => {
  it('файл выбран, режим НЕ выбран — кнопка «Загрузить» неактивна, показана ошибка', () => {
    renderDropzone()
    selectFile()

    // `Button` (packages/ui) — персистентный disabled помечается `aria-disabled`, без нативного `disabled`.
    expect(screen.getByTestId('excel-import-upload-button')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('excel-import-mode-error')).toBeInTheDocument()
  })

  it('файл и режим выбраны — «Загрузить» активна, вызывает POST', async () => {
    const fetchMock = vi.fn((input: string) => {
      if (input.includes('/upload/')) {
        return Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }))
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: { sourceUploadId: 'up-1', totalBatches: 1, totalRows: 10, rejectedByParser: 0 },
          }),
          {
            status: 202,
          },
        ),
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    renderDropzone()
    selectFile()
    fireEvent.click(screen.getByRole('radio', { name: 'Илова кардан/навсозӣ' }))

    expect(screen.getByTestId('excel-import-upload-button')).not.toHaveAttribute('aria-disabled')
    fireEvent.click(screen.getByTestId('excel-import-upload-button'))

    await waitFor(() => {
      expect(screen.getByTestId('excel-import-accepted-summary')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenCalled()
  })

  it('без выбранного файла — «Загрузить» неактивна, ошибки режима нет', () => {
    renderDropzone()
    expect(screen.getByTestId('excel-import-upload-button')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByTestId('excel-import-mode-error')).not.toBeInTheDocument()
  })
})

/** DTJ-441: аптеку сетевого pharmacy_admin выбирает страница (общий пикер вкладок) и передаёт пропом. */
describe('<ExcelImportDropzone /> — аптека сетевого pharmacy_admin (DTJ-441)', () => {
  it('pharmacyId передан пропом — POST уходит с ?pharmacyId=', async () => {
    const fetchMock = vi.fn((_input: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: { sourceUploadId: 'up-1', totalBatches: 1, totalRows: 10, rejectedByParser: 0 },
          }),
          {
            status: 202,
          },
        ),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderDropzone('ph-1')
    selectFile()
    fireEvent.click(screen.getByRole('radio', { name: 'Илова кардан/навсозӣ' }))
    fireEvent.click(screen.getByTestId('excel-import-upload-button'))

    await waitFor(() => {
      expect(screen.getByTestId('excel-import-accepted-summary')).toBeInTheDocument()
    })
    const postUrls = fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.includes('inventory-excel-import'))
    expect(postUrls[0]).toContain('pharmacyId=ph-1')
  })

  it('внутреннего пикера аптеки нет — выбор вынесен на страницу', () => {
    renderDropzone()
    expect(screen.queryByTestId('inventory-pharmacy-picker')).not.toBeInTheDocument()
  })
})

/** DTJ-433 foundIssue: inventory-excel-import.controller.ts разрешает импорт только pharmacy_admin/super_admin. */
describe('<ExcelImportDropzone pharmacyId={pharmacyId} /> — недоступно роли pharmacist (DTJ-433)', () => {
  it('вместо формы загрузки показана подсказка о недостатке прав', () => {
    useAuthStore.setState({
      accessToken: 'tok',
      refreshToken: 'ref',
      user: { id: 'u2', role: 'pharmacist', tenantId: 't1', phoneNumber: null, fullName: null },
    })
    renderDropzone()

    expect(screen.getByTestId('excel-import-readonly-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('excel-import-upload-button')).not.toBeInTheDocument()
  })
})
