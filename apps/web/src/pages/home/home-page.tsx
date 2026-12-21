/**
 * `home-page.tsx` (DTJ-192, `SRS-CAT-001`).
 *
 * Главный экран Customer Web: заголовок, строка поиска, быстрые ссылки на разделы и категории
 * каталога. `SRS-CAT-001`: строка поиска — первый ИНТЕРАКТИВНЫЙ блок (до ссылок, карты и баннеров);
 * над ней только текстовый заголовок. Лента «дешевле рядом» (EP-07) сюда не входит.
 */
import type { ReactElement, ReactNode } from 'react'
import { Link } from 'react-router'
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
  {
    id: 'support',
    to: '/support',
    titleKey: 'web.home.quick.support_title',
    descriptionKey: 'web.home.quick.support_desc',
  },
  {
    id: 'pharmacy',
    to: '/pharmacy-application',
    titleKey: 'web.home.quick.pharmacy_title',
    descriptionKey: 'web.home.quick.pharmacy_desc',
  },
]

const QUICK_LINK_ICONS: Readonly<Record<string, string>> = {
  map: 'M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  support: 'M21 12a9 9 0 1 1-4-7.5M21 4v5h-5M8 12h.01M12 12h.01M16 12h.01',
  pharmacy: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6M12 7v4M10 9h4',
}

/** Строка-ссылка (новый дизайн): иконка в мягкой плашке, заголовок, подпись и стрелка. */
const QuickLinkCard = ({
  link,
  t,
}: {
  readonly link: QuickLink
  readonly t: TranslateFunction
}): ReactElement => (
  <li>
    <Link
      to={link.to}
      data-testid={`home-quick-${link.id}`}
      className="flex h-full min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-brand-primary focus-visible:outline-2"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-brand-primary">
        <svg aria-hidden="true" width={22} height={22} viewBox="0 0 24 24" fill="none">
          <path
            d={QUICK_LINK_ICONS[link.id]}
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-semibold text-ink">{t(link.titleKey)}</span>
        <span className="mt-0.5 text-sm text-ink-muted">{t(link.descriptionKey)}</span>
      </span>
    </Link>
  </li>
)

const CategoriesBlock = ({
  locale,
  t,
}: {
  readonly locale: Locale
  readonly t: TranslateFunction
}): ReactNode => {
  const categories = useCategories()
  if (!categories.isSuccess || categories.data.length === 0) {
    return null
  }
  return (
    <section
      className="flex flex-col gap-3"
      data-testid="home-categories"
      aria-labelledby="home-categories-title"
    >
      <h2 id="home-categories-title" className="text-lg font-bold text-ink">
        {t('web.home.categories.title')}
      </h2>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {categories.data.map((category) => (
          <li key={category.id}>
            <Link
              to={`/search?text=${encodeURIComponent(category.name[locale])}`}
              data-testid="home-category"
              className="flex min-h-20 flex-col justify-between gap-2 rounded-2xl border border-line bg-surface p-3 text-sm leading-snug font-semibold text-ink hover:border-brand-primary"
            >
              <svg
                aria-hidden="true"
                className="text-brand-primary"
                width={22}
                height={22}
                viewBox="0 0 24 24"
                fill="none"
              >
                <path
                  d="M10.5 3.5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7zM7 7l7 7"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </svg>
              {category.name[locale]}
            </Link>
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
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-2 sm:py-6" data-testid="home-page">
      <div className="flex flex-col gap-2">
        <h1 className="text-[26px] leading-tight font-extrabold tracking-tight text-ink sm:text-4xl">
          {t('web.home.title')}
        </h1>
        <p className="text-base text-ink-muted">{t('web.home.subtitle')}</p>
      </div>
      <SearchBar />
      <CategoriesBlock locale={locale} t={t} />
      <section className="flex flex-col gap-3" aria-labelledby="home-quick-title">
        <h2 id="home-quick-title" className="text-lg font-bold text-ink">
          {t('web.home.quick.title')}
        </h2>
        <ul className="grid gap-2.5 sm:grid-cols-3">
          {QUICK_LINKS.map((link) => (
            <QuickLinkCard key={link.id} link={link} t={t} />
          ))}
        </ul>
      </section>
    </section>
  )
}

export default HomePage
