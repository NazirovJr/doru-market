/**
 * `home-page.tsx` (DTJ-192, `SRS-CAT-001`).
 *
 * Главный экран Customer Web: заголовок, строка поиска, быстрые ссылки на разделы и категории
 * каталога. `SRS-CAT-001`: строка поиска — первый ИНТЕРАКТИВНЫЙ блок (до ссылок, карты и баннеров);
 * над ней только текстовый заголовок. Лента «дешевле рядом» (EP-07) сюда не входит.
 */
import type { ReactElement, ReactNode } from 'react'
import { Link } from 'react-router'
import { Badge, Card } from '@dorutj/ui'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { useLocale, type Locale } from '@/shared/config/locale-provider'
import { useCategories } from '@/entities/category/api/use-categories'
import { SearchBar } from '@/features/search/ui/search-bar'

interface QuickLink {
  readonly id: string
  readonly to: string
  readonly titleKey: string
  readonly descriptionKey: string
}

const QUICK_LINKS: readonly QuickLink[] = [
  { id: 'map', to: '/map', titleKey: 'web.home.quick.map_title', descriptionKey: 'web.home.quick.map_desc' },
  { id: 'support', to: '/support', titleKey: 'web.home.quick.support_title', descriptionKey: 'web.home.quick.support_desc' },
  {
    id: 'pharmacy',
    to: '/pharmacy-application',
    titleKey: 'web.home.quick.pharmacy_title',
    descriptionKey: 'web.home.quick.pharmacy_desc',
  },
]

const QuickLinkCard = ({ link, t }: { readonly link: QuickLink; readonly t: TranslateFunction }): ReactElement => (
  <li>
    <Link to={link.to} data-testid={`home-quick-${link.id}`} className="block h-full rounded-md focus-visible:outline-2">
      <Card>
        <span className="block text-base font-semibold text-ink">{t(link.titleKey)}</span>
        <span className="mt-1 block text-sm text-ink-muted">{t(link.descriptionKey)}</span>
      </Card>
    </Link>
  </li>
)

const CategoriesBlock = ({ locale, t }: { readonly locale: Locale; readonly t: TranslateFunction }): ReactNode => {
  const categories = useCategories()
  if (!categories.isSuccess || categories.data.length === 0) {
    return null
  }
  return (
    <section className="flex flex-col gap-3" data-testid="home-categories" aria-labelledby="home-categories-title">
      <h2 id="home-categories-title" className="text-base font-semibold text-ink">
        {t('web.home.categories.title')}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {categories.data.map((category) => (
          <li key={category.id} data-testid="home-category">
            <Badge tone="neutral">{category.name[locale]}</Badge>
          </li>
        ))}
      </ul>
    </section>
  )
}

const HomePage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-4 sm:py-8" data-testid="home-page">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-ink sm:text-3xl">{t('web.home.title')}</h1>
        <p className="text-base text-ink-muted">{t('web.home.subtitle')}</p>
      </div>
      <SearchBar />
      <section className="flex flex-col gap-3" aria-labelledby="home-quick-title">
        <h2 id="home-quick-title" className="text-base font-semibold text-ink">
          {t('web.home.quick.title')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {QUICK_LINKS.map((link) => (
            <QuickLinkCard key={link.id} link={link} t={t} />
          ))}
        </ul>
      </section>
      <CategoriesBlock locale={locale} t={t} />
    </section>
  )
}

export default HomePage
