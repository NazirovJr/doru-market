/**
 * `support-page.spec.tsx` (DTJ-284) — гость/вошедший; смоук: `SupportPage` — тонкая композиция
 * `ContactSupportButton`+`MyTicketsList` (`docs/architecture/clean-architecture.md` §5), реально
 * рендерит их без падений.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import SupportPage from './support-page'

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

function stubFetch(impl: FetchImpl): void {
  vi.stubGlobal('fetch', vi.fn<FetchImpl>(impl))
}

afterEach(() => {
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null })
})

function renderSupport(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={['/support']}>
          <Routes>
            <Route path="/support" element={<SupportPage />} />
            <Route path="/login" element={<div data-testid="login-stub">login</div>} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  )
}

describe('SupportPage (DTJ-284)', () => {
  it('гость: объяснение и кнопка входа вместо пустой страницы', () => {
    stubFetch(() => Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 })))
    renderSupport()

    expect(screen.getByTestId('support-guest')).toBeInTheDocument()
    expect(screen.queryByTestId('contact-support-button')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ворид шудан' }))
    expect(screen.getByTestId('login-stub')).toBeInTheDocument()
  })

  it('вошедший: кнопка «написать в поддержку» и список обращений', async () => {
    useAuthStore.setState({
      accessToken: 'token',
      refreshToken: 'r',
      user: { id: '1', role: 'customer', tenantId: null, phoneNumber: null, fullName: null },
    })
    stubFetch(() => Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 })))
    renderSupport()

    expect(screen.getByTestId('contact-support-button')).toBeInTheDocument()
    await waitFor(() => { expect(screen.getByTestId('my-tickets-empty')).toBeInTheDocument() })
  })
})
