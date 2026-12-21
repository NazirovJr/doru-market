import { useEffect, type ReactElement } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { useT } from '@dorutj/i18n'
import { LanguageSwitcher, TenantBrandLogo, useTenantBranding } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { CartHeaderLink } from '@/features/cart/ui/cart-header-link'
import { UserMenu } from '@/features/auth/ui/user-menu'

const NAV_ITEMS: readonly { readonly to: string; readonly labelKey: string }[] = [
  { to: '/search', labelKey: 'web.nav.search' },
  { to: '/map', labelKey: 'web.nav.map' },
  { to: '/support', labelKey: 'web.nav.support' },
]

const NAV_LINK_BASE =
  'inline-flex min-h-12 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap'

const navLinkClass = ({ isActive }: { readonly isActive: boolean }): string =>
  `${NAV_LINK_BASE} ${isActive ? 'bg-ink text-surface' : 'text-ink-muted hover:bg-canvas hover:text-ink'}`

/** Нижняя навигация на телефоне (новый дизайн): четыре главных раздела всегда под большим пальцем. */
const TAB_ITEMS: readonly { readonly to: string; readonly labelKey: string; readonly icon: string }[] = [
  { to: '/', labelKey: 'web.nav.home', icon: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z' },
  { to: '/search', labelKey: 'web.nav.search', icon: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4' },
  { to: '/cart', labelKey: 'web.nav.cart', icon: 'M3 4h2l2.4 11h11.2L21 7H6.2M9 20h.01M18 20h.01' },
  {
    to: '/orders',
    labelKey: 'web.nav.orders',
    icon: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h3',
  },
]

const tabLinkClass = ({ isActive }: { readonly isActive: boolean }): string =>
  `flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${isActive ? 'text-brand-primary' : 'text-ink-muted'}`

const BottomTabBar = ({
  label,
  t,
}: {
  readonly label: string
  readonly t: (key: string) => string
}): ReactElement => (
  <nav
    aria-label={label}
    data-testid="bottom-tabbar"
    className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-surface md:hidden"
  >
    {TAB_ITEMS.map((item) => (
      <NavLink key={item.to} to={item.to} end={item.to === '/'} className={tabLinkClass}>
        <svg aria-hidden="true" width={24} height={24} viewBox="0 0 24 24" fill="none">
          <path
            d={item.icon}
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t(item.labelKey)}
      </NavLink>
    ))}
  </nav>
)

export const AppLayout = (): ReactElement => {
  const { locale, setLocale } = useLocale()
  const { t } = useT(locale)
  const brandName = useTenantBranding()?.brandName ?? t('brand.name')

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 px-4 py-2">
          <Link to="/" className="flex min-h-12 items-center gap-2 text-lg font-bold">
            <TenantBrandLogo fallbackName={t('brand.name')} size={36} />
            <span data-testid="brand-name">{brandName}</span>
          </Link>
          <div className="order-2 ml-auto flex items-center gap-1 md:order-3">
            <CartHeaderLink />
            <UserMenu />
          </div>
          <div className="order-3 flex w-full items-center justify-end gap-2 pb-1 md:order-2 md:pb-0 md:w-auto md:flex-1">
            <nav
              aria-label={t('web.nav.label')}
              className="-mx-1 hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex"
              data-testid="main-nav"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink key={item.to} to={item.to} className={navLinkClass}>
                  {t(item.labelKey)}
                </NavLink>
              ))}
            </nav>
            <LanguageSwitcher
              currentLocale={locale}
              onChange={setLocale}
              aria-label={t('web.nav.language_label')}
            />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 md:pb-8">
        <Outlet />
      </main>
      <BottomTabBar label={t('web.nav.tabbar_label')} t={t} />
    </div>
  )
}
