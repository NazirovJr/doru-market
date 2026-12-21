import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { LocaleProvider } from '@/shared/config/locale-provider'
import HomePage from './home-page'

/**
 * `home-page.spec.tsx` (DTJ-192, `SRS-CAT-001`).
 *
 * `SRS-CAT-001` требует визуальный regression-тест Playwright для порядка блоков первого
 * экрана — инфраструктура Playwright (EP-19 baseline) на момент этого тикета в репозитории ещё
 * не заведена (нет `playwright.config.*`, `pnpm` скрипта e2e). Этот тест — доступная сейчас
 * замена на уровне компонента: `SearchBar` обязан быть ЕДИНСТВЕННЫМ/первым содержательным
 * элементом `HomePage` (не карта, не баннер) — как только Playwright появится, DOM-порядок здесь
 * даёт то же самое утверждение, которое перейдёт в снапшот-тест.
 */

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderHomePage(): ReturnType<typeof render> {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={['/']}>
          <HomePage />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  )
}

const categoriesBody = {
  data: [
    { id: 1, slug: 'a', name: { tj: 'Дард', ru: 'Обезболивающие', en: 'Analgesics' }, children: [] },
    { id: 4, slug: 'b', name: { tj: 'Шамолхӯрӣ', ru: 'Противопростудные', en: 'Cold' }, children: [] },
  ],
}

function stubApi(categories: unknown = categoriesBody): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      new Response(JSON.stringify(url.includes('/categories') ? categories : { data: [] }), { status: 200 }),
    ),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('HomePage (DTJ-192, SRS-CAT-001)', () => {
  it('строка поиска стоит до быстрых ссылок и категорий; над ней только текстовый заголовок', () => {
    stubApi()
    renderHomePage()

    const home = screen.getByTestId('home-page')
    const searchBar = screen.getByTestId('search-bar')
    expect(home.querySelector('h1')).not.toBeNull()
    const quick = screen.getByTestId('home-quick-map')
    expect(searchBar.compareDocumentPosition(quick) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(home.querySelector('h1')?.compareDocumentPosition(searchBar)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('быстрые ссылки ведут на карту, поддержку и заявку аптеки', () => {
    stubApi()
    renderHomePage()

    expect(screen.getByTestId('home-quick-map')).toHaveAttribute('href', '/map')
    expect(screen.getByTestId('home-quick-support')).toHaveAttribute('href', '/support')
    expect(screen.getByTestId('home-quick-pharmacy')).toHaveAttribute('href', '/pharmacy-application')
  })

  it('категории из GET /categories показываются на языке интерфейса', async () => {
    stubApi()
    renderHomePage()

    const items = await screen.findAllByTestId('home-category')
    expect(items.map((item) => item.textContent)).toEqual(['Дард', 'Шамолхӯрӣ'])
    // Поиск по названию категории ничего не находит — плитка ведёт на фильтр по id.
    expect(items[0]?.getAttribute('href')).toMatch(/^\/search\?categoryId=\d+$/)
  })

  it('пустой или недоступный список категорий не ломает экран и не рисует блок', async () => {
    const fetchMock = stubApi({ data: [] })
    renderHomePage()

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('home-categories')).not.toBeInTheDocument()
  })
})
