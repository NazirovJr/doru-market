import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useT } from '@dorutj/i18n'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { PhoneStep } from './phone-step'

const { t } = useT('tj')

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PhoneStep', () => {
  it('на первом шаге кнопка называется «Получить код», а не «Отправить повторно»', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LocaleProvider>
          <PhoneStep onSuccess={() => undefined} />
        </LocaleProvider>
      </QueryClientProvider>,
    )

    const button = screen.getByRole('button', { name: t('auth.login.send_code') })
    expect(button).toHaveAttribute('type', 'submit')
    expect(screen.queryByText(t('auth.login.resend_code'))).not.toBeInTheDocument()
    expect(button.getAttribute('style')).toBeNull()
  })

  it('429 при запросе кода показывает сообщение о лимите запросов, а не про неверные попытки', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ error: { code: 'RATE_LIMITED' } }), { status: 429 })),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        <LocaleProvider>
          <PhoneStep onSuccess={() => undefined} />
        </LocaleProvider>
      </QueryClientProvider>,
    )

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '937001122' } })
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => {
      expect(screen.getByTestId('phone-step-error')).toHaveTextContent(t('ux.error.otp_request_rate_limited'))
    })
    expect(screen.getByTestId('phone-step-error')).not.toHaveTextContent(t('ux.error.otp_locked'))
  })
})
