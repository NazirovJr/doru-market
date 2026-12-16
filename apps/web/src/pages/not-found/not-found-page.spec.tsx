import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useT } from '@dorutj/i18n'
import { LocaleProvider } from '@/shared/config/locale-provider'
import NotFoundPage from './not-found-page'
import { RouteErrorPage } from './route-error-page'

const { t } = useT('tj')

function renderAt(path: string): void {
  const router = createMemoryRouter(
    [
      { path: '/', element: <div data-testid="home">home</div> },
      {
        path: '/boom',
        element: <div />,
        loader: (): never => {
          throw new Error('boom')
        },
        errorElement: <RouteErrorPage />,
      },
      { path: '*', element: <NotFoundPage /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <LocaleProvider>
      <RouterProvider router={router} />
    </LocaleProvider>,
  )
}

describe('страницы ошибок маршрутизации', () => {
  it('неизвестный адрес — страница «не найдено» со ссылкой на главную', () => {
    renderAt('/no-such-page')

    expect(screen.getByTestId('not-found-page')).toHaveTextContent(t('web.not_found.title'))
    fireEvent.click(screen.getByRole('button', { name: t('web.not_found.cta') }))
    expect(screen.getByTestId('home')).toBeInTheDocument()
  })

  it('ошибка рендера маршрута — общая страница ошибки вместо дефолтной React Router', async () => {
    renderAt('/boom')

    expect(await screen.findByTestId('route-error-page')).toHaveTextContent(t('web.error.title'))
    expect(screen.queryByText('Hey developer', { exact: false })).not.toBeInTheDocument()
  })

  it('404 роутера без catch-all показывает «не найдено» в errorElement', () => {
    const router = createMemoryRouter(
      [{ path: '/', element: <div>home</div>, errorElement: <RouteErrorPage /> }],
      { initialEntries: ['/zzz'] },
    )
    render(
      <LocaleProvider>
        <RouterProvider router={router} />
      </LocaleProvider>,
    )

    expect(screen.getByTestId('route-error-page')).toHaveTextContent(t('web.not_found.title'))
  })
})
