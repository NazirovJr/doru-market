import { useState, type ReactElement } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { Button, IconButton, LanguageSwitcher, TenantBrandLogo } from '@dorutj/ui'
import type { UserRole } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/auth/auth-store'
import { getRoutesForRole, NAV_GROUPS, type NavGroup, type RouteConfig } from '@/app/role-routes'

const SIDE_NAV_ID = 'admin-side-nav'

function resolveActivePath(roleRoutes: readonly RouteConfig[], pathname: string): string {
  const sorted = [...roleRoutes].sort((a, b) => b.path.length - a.path.length)
  const match = sorted.find(
    (item) => pathname === `/admin/${item.path}` || pathname.startsWith(`/admin/${item.path}/`),
  )
  return match?.path ?? ''
}

function groupRoutes(
  roleRoutes: readonly RouteConfig[],
): readonly { readonly group: NavGroup; readonly items: readonly RouteConfig[] }[] {
  return NAV_GROUPS.map((group) => ({
    group,
    items: roleRoutes.filter((item) => item.group === group),
  })).filter((entry) => entry.items.length > 0)
}

const MenuIcon = ({ open }: { readonly open: boolean }): ReactElement => (
  <svg
    aria-hidden="true"
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 5h14M3 10h14M3 15h14" />}
  </svg>
)

interface SideNavProps {
  readonly roleRoutes: readonly RouteConfig[]
  readonly activePath: string
  readonly isOpen: boolean
  readonly onNavigate: () => void
  readonly t: TranslateFunction
}

const SideNav = ({ roleRoutes, activePath, isOpen, onNavigate, t }: SideNavProps): ReactElement => (
  <nav
    id={SIDE_NAV_ID}
    aria-label={t('admin.shell.nav_aria_label')}
    className={`${isOpen ? 'flex' : 'hidden'} min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain border-t border-line px-3 py-4 lg:flex lg:flex-1 lg:border-t-0`}
  >
    {groupRoutes(roleRoutes).map(({ group, items }) => (
      <div key={group} className="flex flex-col gap-1">
        <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          {t(`admin.nav.group.${group}`)}
        </h2>
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => {
            const isActive = item.path === activePath
            return (
              <li key={item.path}>
                <Link
                  to={`/admin/${item.path}`}
                  onClick={onNavigate}
                  aria-current={isActive ? 'page' : undefined}
                  className={`block rounded-sm px-3 py-1.5 text-sm transition-colors ${
                    isActive ? 'bg-primary font-medium text-surface' : 'text-ink hover:bg-page'
                  }`}
                >
                  {t(item.titleKey)}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    ))}
  </nav>
)

export const AppLayout = (): ReactElement => {
  const { locale, setLocale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  const location = useLocation()
  const user = useAuthStore((state) => state.user)
  const clearSession = useAuthStore((state) => state.clear)
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  const roleRoutes = getRoutesForRole((user?.role ?? null) as UserRole | null)
  const activePath = resolveActivePath(roleRoutes, location.pathname)
  const hasNav = roleRoutes.length > 0

  function handleLogout(): void {
    clearSession()
    void navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-page text-ink lg:flex">
      {hasNav ? (
        <aside className="flex flex-col border-b border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:min-h-0 lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <TenantBrandLogo fallbackName={t('brand.name')} size={32} />
            <div className="lg:hidden">
              <IconButton
                aria-label={t(isMenuOpen ? 'admin.shell.menu_close' : 'admin.shell.menu_open')}
                aria-expanded={isMenuOpen}
                aria-controls={SIDE_NAV_ID}
                icon={<MenuIcon open={isMenuOpen} />}
                onClick={() => {
                  setIsMenuOpen((value) => !value)
                }}
              />
            </div>
          </div>
          <SideNav
            roleRoutes={roleRoutes}
            activePath={activePath}
            isOpen={isMenuOpen}
            onNavigate={() => {
              setIsMenuOpen(false)
            }}
            t={t}
          />
        </aside>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 sm:px-6">
          <span className="truncate text-sm text-ink-muted" data-testid="shell-staff-label">
            {user?.fullName ?? t('admin.shell.staff_fallback')}
          </span>
          <div className="flex items-center gap-3">
            <LanguageSwitcher
              currentLocale={locale}
              onChange={setLocale}
              aria-label={t('admin.shell.language_switcher_aria_label')}
            />
            <Button type="button" variant="ghost" onClick={handleLogout} data-testid="shell-logout-button">
              {t('admin.shell.logout')}
            </Button>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
