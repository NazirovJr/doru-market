import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { useT } from '@dorutj/i18n'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { PhoneStep } from './phone-step'

const { t } = useT('tj')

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
})
