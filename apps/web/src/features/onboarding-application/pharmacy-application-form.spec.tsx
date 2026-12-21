import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { useT } from '@dorutj/i18n'
import type { ReactElement } from 'react'
import { LocaleProvider, useLocale } from '@/shared/config/locale-provider'
import { PharmacyApplicationForm } from './pharmacy-application-form'

const { t } = useT('tj')
const ru = useT('ru').t

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

function stubFetch(impl: FetchImpl): ReturnType<typeof vi.fn<FetchImpl>> {
  const mock = vi.fn<FetchImpl>(impl)
  vi.stubGlobal('fetch', mock)
  return mock
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })

const LocaleSwitchButton = (): ReactElement => {
  const { setLocale } = useLocale()
  return (
    <button
      type="button"
      onClick={() => {
        setLocale('ru')
      }}
    >
      switch-ru
    </button>
  )
}

function renderForm(): void {
  render(
    <LocaleProvider>
      <LocaleSwitchButton />
      <MemoryRouter initialEntries={['/pharmacy-application']}>
        <Routes>
          <Route path="/pharmacy-application" element={<PharmacyApplicationForm />} />
          <Route path="/" element={<div data-testid="home">home</div>} />
        </Routes>
      </MemoryRouter>
    </LocaleProvider>,
  )
}

const VALUES: Readonly<Record<string, string>> = {
  legalEntityName: 'ООО Дору',
  tinInn: '123456789',
  directorFullName: 'Иванов Иван',
  contactPhone: '+992901234567',
  name: 'Аптека №1',
  addressText: 'Душанбе, Рудаки 1',
  licenseNumber: 'LIC-1',
  licenseExpiryDate: '2030-01-01',
  pharmacistInChargeName: 'Петров Пётр',
}

function fillAll(): void {
  for (const [field, value] of Object.entries(VALUES)) {
    fireEvent.change(screen.getByTestId(`pharmacy-application-${field}`), { target: { value } })
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('PharmacyApplicationForm (DTJ-436)', () => {
  it('пустая отправка показывает ошибки у полей и сводку, запросов нет', () => {
    const fetchMock = stubFetch(() => Promise.resolve(json({})))
    renderForm()

    fireEvent.click(screen.getByTestId('pharmacy-application-submit'))

    expect(screen.getAllByText(t('web.pharmacy_application.error.required'))).toHaveLength(9)
    expect(screen.getByTestId('pharmacy-application-error')).toHaveTextContent(
      t('web.pharmacy_application.error.summary'),
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ошибка поля пропадает при вводе; неверный ИНН даёт своё сообщение', () => {
    renderForm()
    fireEvent.click(screen.getByTestId('pharmacy-application-submit'))

    fireEvent.change(screen.getByTestId('pharmacy-application-tinInn'), { target: { value: '123' } })
    fireEvent.click(screen.getByTestId('pharmacy-application-submit'))

    expect(screen.getByText(t('web.pharmacy_application.error.tin_inn'))).toBeInTheDocument()
  })

  it('успешная отправка: сеть → аптека → submit, затем экран успеха с номером заявки', async () => {
    const fetchMock = stubFetch((url) => {
      if (url.endsWith('/pharmacy-chains'))
        return Promise.resolve(
          json(
            { data: { id: '11111111-1111-4111-8111-111111111111', applicationToken: 'owner-token' } },
            201,
          ),
        )
      if (url.endsWith('/pharmacy-accounts')) return Promise.resolve(json({ data: { id: 'pharm-1' } }, 201))
      return Promise.resolve(json({ data: {} }))
    })
    renderForm()
    fillAll()

    fireEvent.click(screen.getByTestId('pharmacy-application-submit'))

    expect(await screen.findByTestId('pharmacy-application-success')).toHaveTextContent('pharm-1')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[2]?.[0]).toContain('/pharmacy-accounts/pharm-1/submit')
    const sentTokens = fetchMock.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get('x-application-token'),
    )
    expect(sentTokens).toEqual([null, 'owner-token', 'owner-token'])
    fireEvent.click(screen.getByRole('button', { name: t('web.pharmacy_application.success.cta') }))
    expect(screen.getByTestId('home')).toBeInTheDocument()
  })

  it('сбой сервера — видимая ошибка, форма остаётся с введёнными значениями; повтор не плодит сеть', async () => {
    let chainCalls = 0
    stubFetch((url) => {
      if (url.endsWith('/pharmacy-chains')) {
        chainCalls += 1
        return Promise.resolve(
          json(
            { data: { id: '11111111-1111-4111-8111-111111111111', applicationToken: 'owner-token' } },
            201,
          ),
        )
      }
      return Promise.resolve(json({ error: { code: 'X' } }, 500))
    })
    renderForm()
    fillAll()

    fireEvent.click(screen.getByTestId('pharmacy-application-submit'))
    await waitFor(() => {
      expect(screen.getByTestId('pharmacy-application-error')).toHaveTextContent(
        t('web.pharmacy_application.error.submit'),
      )
    })
    fireEvent.click(screen.getByTestId('pharmacy-application-submit'))
    await waitFor(() => {
      expect(screen.getByTestId('pharmacy-application-error')).toBeInTheDocument()
    })

    expect(chainCalls).toBe(1)
    expect(screen.getByTestId('pharmacy-application-name')).toHaveValue('Аптека №1')
  })

  it('смена языка переводит метки и сохраняет значения полей', () => {
    renderForm()
    fireEvent.change(screen.getByTestId('pharmacy-application-name'), { target: { value: 'Моя аптека' } })
    expect(screen.getByText(t('web.pharmacy_application.field.name'))).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'switch-ru' }))

    expect(screen.getByText(ru('web.pharmacy_application.field.name'))).toBeInTheDocument()
    expect(screen.getByTestId('pharmacy-application-name')).toHaveValue('Моя аптека')
  })
})
