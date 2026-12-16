/**
 * Готовая ссылка «Мои заказы» для шапки/меню пользователя (вставляется в `app/layout.tsx`).
 * Гостю не показывается: список заказов доступен только аутентифицированному покупателю.
 */
import type { ReactElement } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import { useAuthStore } from '@/shared/api/auth-store'
import { useLocale } from '@/shared/config/locale-provider'

export const MyOrdersLink = (): ReactElement | null => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const isAuthenticated = useAuthStore((state) => state.accessToken !== null)
  if (!isAuthenticated) return null
  return (
    <Link to="/orders" data-testid="header-my-orders-link" className="inline-flex min-h-12 items-center text-sm font-semibold text-ink">
      {t('customer.orders.nav.my_orders')}
    </Link>
  )
}
