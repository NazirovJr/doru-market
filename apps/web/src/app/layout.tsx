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

const NAV_LINK_BASE = 'inline-flex min-h-12 items-center rounded-md px-1.5 text-sm whitespace-nowrap'

const navLinkClass = ({ isActive }: { readonly isActive: boolean }): string =>
  `${NAV_LINK_BASE} ${isActive ? 'font-semibold text-ink underline underline-offset-4' : 'text-ink-muted hover:text-ink'}`

export const AppLayout = (): ReactElement => {
  const { locale, setLocale } = useLocale()
  const { t } = useT(locale)
  const brandName = useTenantBranding()?.brandName ?? t('brand.name')

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  return (
    <div className="flex min-h-screen flex-col bg-surface text-ink">
      <header className="flex flex-wrap items-center gap-x-4 border-b border-line px-4 py-2">
        <Link to="/" className="flex min-h-12 items-center gap-2 font-semibold">
          <TenantBrandLogo fallbackName={t('brand.name')} size={32} />
          <span data-testid="brand-name">{brandName}</span>
        </Link>
        <div className="order-2 ml-auto flex items-center gap-2 md:order-3">
          <LanguageSwitcher currentLocale={locale} onChange={setLocale} aria-label={t('web.nav.language_label')} />
          <CartHeaderLink />
        </div>
        <nav
          aria-label={t('web.nav.label')}
          className="order-3 flex w-full items-center gap-0 md:order-2 md:w-auto md:flex-1"
          data-testid="main-nav"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} className={navLinkClass}>
              {t(item.labelKey)}
            </NavLink>
          ))}
          <div className="ml-auto">
            <UserMenu />
          </div>
        </nav>
      </header>
      <main className="flex-1 p-4">
        <Outlet />
      </main>
    </div>
  )
}
