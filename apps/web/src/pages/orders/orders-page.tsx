/** `/orders` — «Мои заказы» текущего покупателя. */
import type { ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import { LoginRequired, MyOrdersList } from '@/features/customer-orders'

const OrdersPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const isAuthenticated = useAuthStore((state) => state.accessToken !== null)
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4" data-testid="orders-page">
      <h1 className="m-0 text-[26px] leading-tight font-extrabold tracking-tight text-ink">
        {t('customer.orders.list.title')}
      </h1>
      {isAuthenticated ? <MyOrdersList /> : <LoginRequired />}
    </section>
  )
}

export default OrdersPage
