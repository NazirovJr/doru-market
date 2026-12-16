import { beforeEach, describe, expect, it } from 'vitest'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AppLayout } from './layout'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { useAuthStore, type AuthUser } from '@/shared/auth/auth-store'

function renderShell(initialPath = '/admin/tenants'): void {
  const router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: '/admin/tenants', element: <div>tenants-screen</div> },
          { path: '/admin/my-pharmacies', element: <div>my-pharmacies-screen</div> },
          { path: '/admin/support-tickets', element: <div>support-screen</div> },
        ],
      },
    ],
    { initialEntries: [initialPath] },
  )
  render(
    <LocaleProvider>
      <RouterProvider router={router} />
    </LocaleProvider>,
  )
}

function setUser(user: AuthUser): void {
  useAuthStore.setState({ accessToken: 'tok', refreshToken: 'ref', user })
}

beforeEach(() => {
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null })
  window.localStorage.clear()
})

describe('<AppLayout /> — меню по ролям (критерии приёмки 1/2 DTJ-434)', () => {
  it('super_admin видит разделы super_admin (tenants и т.д.), не видит my-pharmacies', () => {
    setUser({ id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: 'Boss' })
    renderShell()

    const nav = screen.getByRole('navigation', { name: 'Гардиши кабинети маъмурият' })
    expect(within(nav).getByText('Тенантҳо')).toBeInTheDocument()
    expect(within(nav).queryByText('Нуқтаҳои ман')).not.toBeInTheDocument()
  })

  it('меню прокручивается внутри боковой панели фиксированной высоты, а не страницей', () => {
    setUser({ id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: 'Boss' })
    renderShell()

    const nav = screen.getByRole('navigation', { name: 'Гардиши кабинети маъмурият' })
    expect(nav).toHaveClass('overflow-y-auto', 'min-h-0')
    expect(nav.parentElement).toHaveClass('lg:sticky', 'lg:h-dvh')
  })

  it('pharmacy_admin видит «Нуқтаҳои ман» первым разделом, не видит «Тенантҳо»', () => {
    setUser({ id: 'u2', role: 'pharmacy_admin', tenantId: 't1', phoneNumber: null, fullName: null })
    renderShell('/admin/my-pharmacies')

    const nav = screen.getByRole('navigation', { name: 'Гардиши кабинети маъмурият' })
    expect(within(nav).getByText('Нуқтаҳои ман')).toBeInTheDocument()
    expect(within(nav).queryByText('Тенантҳо')).not.toBeInTheDocument()
  })

  it('super_admin видит группы меню и модерацию/поддержку (раньше они были недоступны из UI)', () => {
    setUser({ id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: 'Boss' })
    renderShell()

    const nav = screen.getByRole('navigation', { name: 'Гардиши кабинети маъмурият' })
    expect(within(nav).getAllByRole('heading', { level: 2 })).toHaveLength(7)
    expect(within(nav).getByText('Навбати тасдиқ')).toBeInTheDocument()
    expect(within(nav).getByText('Мурожиатҳои дастгирӣ')).toBeInTheDocument()
  })

  it('support_agent видит только раздел поддержки', () => {
    setUser({ id: 'u4', role: 'support_agent', tenantId: 't1', phoneNumber: null, fullName: null })
    renderShell('/admin/support-tickets')

    const nav = screen.getByRole('navigation', { name: 'Гардиши кабинети маъмурият' })
    expect(within(nav).getAllByRole('link')).toHaveLength(1)
    expect(within(nav).getByText('Мурожиатҳои дастгирӣ')).toBeInTheDocument()
  })

  it('на узком экране меню сворачивается кнопкой', () => {
    setUser({ id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: null })
    renderShell()

    const toggle = screen.getByRole('button', { name: 'Кушодани меню' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Пӯшидани меню' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('шапка показывает имя из сессии, фолбэк — когда имени нет', () => {
    setUser({ id: 'u3', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: null })
    renderShell()

    expect(screen.getByTestId('shell-staff-label')).toHaveTextContent('Корманд')
  })

  it('выход очищает сессию', () => {
    setUser({ id: 'u1', role: 'super_admin', tenantId: null, phoneNumber: null, fullName: null })
    renderShell()

    screen.getByTestId('shell-logout-button').click()

    expect(useAuthStore.getState().user).toBeNull()
  })
})
