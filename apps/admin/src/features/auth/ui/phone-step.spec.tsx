import { afterEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useT } from '@dorutj/i18n'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { PhoneStep } from './phone-step'

const { t } = useT('tj')

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PhoneStep', () => {
  it('429 при запросе кода показывает сообщение о лимите запросов, а не про неверные попытки', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ error: { code: 'RATE_LIMITED' } }), { status: 429 })),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(
      <LocaleProvider>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
          <PhoneStep onSuccess={() => undefined} />
        </QueryClientProvider>
      </LocaleProvider>,
    )

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '937001122' } })
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => {
      expect(screen.getByTestId('phone-step-error')).toHaveTextContent(t('ux.error.otp_request_rate_limited'))
    })
    expect(screen.getByTestId('phone-step-error')).not.toHaveTextContent(t('ux.error.otp_locked'))
  })
})
