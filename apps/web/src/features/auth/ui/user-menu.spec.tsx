import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { useT } from '@dorutj/i18n'
import { useAuthStore } from '@/shared/api/auth-store'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { UserMenu } from './user-menu'

const { t } = useT('tj')

function renderMenu(): void {
  const router = createMemoryRouter(
    [
      { path: '/', element: <UserMenu /> },
      { path: '/orders', element: <div data-testid="orders-page">orders</div> },
      { path: '/login', element: <div data-testid="login-page">login</div> },
    ],
    { initialEntries: ['/'] },
  )
  render(
    <LocaleProvider>
      <RouterProvider router={router} />
    </LocaleProvider>,
  )
}

afterEach(() => {
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null })
})

describe('UserMenu', () => {
  it('гость видит ссылку «Войти» на /login', () => {
    renderMenu()

    expect(screen.getByTestId('header-login-link')).toHaveAttribute('href', '/login')
    expect(screen.getByTestId('header-login-link')).toHaveTextContent(t('web.nav.login'))
  })

  it('вошедший: меню содержит «Мои заказы» на /orders и закрывается по Escape', () => {
    useAuthStore.setState({
      accessToken: 'a',
      refreshToken: 'r',
      user: { id: '1', role: 'customer', tenantId: null, phoneNumber: '+992900000000', fullName: null },
    })
    renderMenu()

    const trigger = screen.getByTestId('user-menu-trigger')
    expect(trigger).toHaveTextContent('+992900000000')
    fireEvent.click(trigger)
    expect(screen.getByTestId('user-menu-orders')).toHaveAttribute('href', '/orders')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('user-menu-orders')).not.toBeInTheDocument()
  })

  it('«Выйти» очищает сессию и возвращает на главную', () => {
    useAuthStore.setState({
      accessToken: 'a',
      refreshToken: 'r',
      user: { id: '1', role: 'customer', tenantId: null, phoneNumber: null, fullName: 'Алишер' },
    })
    renderMenu()

    fireEvent.click(screen.getByTestId('user-menu-trigger'))
    fireEvent.click(screen.getByTestId('user-menu-logout'))

    expect(useAuthStore.getState().user).toBeNull()
    expect(screen.getByTestId('header-login-link')).toBeInTheDocument()
  })
})
