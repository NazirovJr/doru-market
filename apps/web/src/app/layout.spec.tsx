import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AppLayout } from '@/app/layout'
import { useCartSessionStore } from '@/features/cart/model/cart-session-store'
import { LocaleProvider } from '@/shared/config/locale-provider'

function renderLayout(): ReturnType<typeof render> {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <QueryClientProvider client={queryClient}>
            <LocaleProvider>
              <AppLayout />
            </LocaleProvider>
          </QueryClientProvider>
        ),
        children: [{ index: true, element: <div data-testid="child">ok</div> }],
      },
    ],
    { initialEntries: ['/'] },
  )
  return render(<RouterProvider router={router} />)
}

afterEach(() => {
  window.localStorage.clear()
  useCartSessionStore.setState({ sessionToken: null })
})

describe('AppLayout (smoke)', () => {
  it('рендерится с брендом и переключателем языка без падений', () => {
    renderLayout()

    expect(screen.getByTestId('brand-name')).toHaveTextContent('DoruTJ')
    expect(screen.getByRole('group', { name: 'Забон' })).toBeInTheDocument()
    expect(screen.getByTestId('child')).toHaveTextContent('ok')
  })

  it('навигация: Поиск, Карта, Поддержка и вход для гостя', () => {
    renderLayout()

    const nav = screen.getByTestId('main-nav')
    expect(within(nav).getByRole('link', { name: 'Ҷустуҷӯ' })).toHaveAttribute('href', '/search')
    expect(within(nav).getByRole('link', { name: 'Харита' })).toHaveAttribute('href', '/map')
    expect(within(nav).getByRole('link', { name: 'Дастгирӣ' })).toHaveAttribute('href', '/support')
    expect(screen.getByTestId('header-login-link')).toHaveAttribute('href', '/login')
  })

  it('смена языка обновляет подписи и <html lang>', () => {
    renderLayout()
    expect(document.documentElement.lang).toBe('tj')

    fireEvent.click(screen.getByRole('button', { name: 'RU' }))

    expect(document.documentElement.lang).toBe('ru')
    expect(within(screen.getByTestId('main-nav')).getByRole('link', { name: 'Поиск' })).toBeInTheDocument()
    expect(
      within(screen.getByTestId('bottom-tabbar')).getByRole('link', { name: 'Поиск' }),
    ).toBeInTheDocument()
  })

  it('в шапке есть ссылка на корзину', () => {
    renderLayout()

    expect(screen.getByTestId('header-cart-link')).toHaveAttribute('href', '/cart')
  })

  it('нижнее меню: Главная, Поиск, Корзина, Мои заказы', () => {
    renderLayout()

    const links = within(screen.getByTestId('bottom-tabbar')).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/', '/search', '/cart', '/orders'])
    expect(links[0]).toHaveTextContent('Асосӣ')
  })
})
