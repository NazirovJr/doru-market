import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ACCESS_TOKEN_STORAGE_KEY } from '@/shared/auth/current-role'
import { usePharmacyNames } from './use-name-lookups'

const PHARMACY_ID = 'e0000000-0000-4000-8000-000000000001'

function fakeJwt(payload: Record<string, unknown>): string {
  const base64url = (obj: unknown): string =>
    btoa(JSON.stringify(obj)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  return `${base64url({ alg: 'none' })}.${base64url(payload)}.sig`
}

function wrapper({ children }: { readonly children: ReactNode }): ReactNode {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

describe('usePharmacyNames', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ data: [{ id: PHARMACY_ID, name: 'Аптека Шифо' }] }), { status: 200 }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('pharmacy_admin: запрашивает scope=own и получает название аптеки', async () => {
    localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, fakeJwt({ role: 'pharmacy_admin' }))
    const { result } = renderHook(() => usePharmacyNames(), { wrapper })
    await waitFor(() => {
      expect(result.current(PHARMACY_ID)).toBe('Аптека Шифо')
    })
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('scope=own')
  })

  it('super_admin: общий список без scope', async () => {
    localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, fakeJwt({ role: 'super_admin' }))
    const { result } = renderHook(() => usePharmacyNames(), { wrapper })
    await waitFor(() => {
      expect(result.current(PHARMACY_ID)).toBe('Аптека Шифо')
    })
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain('scope=')
  })

  it('роль без доступа: запрос не отправляется', () => {
    localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, fakeJwt({ role: 'courier' }))
    renderHook(() => usePharmacyNames(), { wrapper })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
