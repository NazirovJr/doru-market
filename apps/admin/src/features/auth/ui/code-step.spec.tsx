import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useT } from '@dorutj/i18n'
import { LocaleProvider } from '@/shared/config/locale-provider'
import { type LoginFlowState } from '@/features/auth/model/login-flow.model'
import { CodeStep } from './code-step'

const { t } = useT('tj')
const OTP_LENGTH = 6
const STATE: LoginFlowState = {
  step: 'code',
  phone: '+992937001122',
  otpRequestId: 'req-1',
  attemptsLeft: 5,
  resendCooldownSeconds: 0,
  errorCode: null,
}
const noop = (): void => undefined

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('CodeStep', () => {
  it('403 ACCOUNT_BLOCKED: видно, что аккаунт заблокирован, а не общая ошибка сервера', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'ACCOUNT_BLOCKED' } }), { status: 403 }),
        ),
      ),
    )
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        <LocaleProvider>
          <CodeStep
            state={STATE}
            onSuccess={noop}
            onMismatch={noop}
            onExpired={noop}
            onLocked={noop}
            onResend={noop}
            onCooldownTick={noop}
          />
        </LocaleProvider>
      </QueryClientProvider>,
    )

    screen
      .getAllByRole('textbox')
      .slice(0, OTP_LENGTH)
      .forEach((cell, index) => {
        fireEvent.change(cell, { target: { value: String(index) } })
      })

    await waitFor(() => {
      expect(screen.getByTestId('code-step-error')).toHaveTextContent(t('ux.error.account_blocked'))
    })
  })
})
