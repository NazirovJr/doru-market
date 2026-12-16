import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { getClientEnv } from '@/shared/config/env'
import { useCategories } from './use-categories'

const wrapper = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCategories', () => {
  it('запрашивает GET /api/v1/categories и отдаёт дерево', async () => {
    const tree = [{ id: 1, slug: 'a', name: { tj: 'А', ru: 'Б', en: 'C' }, children: [] }]
    const fetchMock = vi.fn((_url: string) => Promise.resolve(new Response(JSON.stringify({ data: tree }), { status: 200 })))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useCategories(), { wrapper })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })
    expect(result.current.data).toEqual(tree)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${getClientEnv().apiBaseUrl}/api/v1/categories`)
  })
})
