/** `/orders/:id` — статус заказа покупателя; кнопку поддержки подставляет страница (фичи изолированы). */
import type { ReactElement } from 'react'
import { Link, useParams } from 'react-router'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import { LoginRequired, OrderDetailView } from '@/features/customer-orders'
import { ContactSupportButton } from '@/features/support/ui/ContactSupportButton'

const OrderDetailPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { id } = useParams<{ id: string }>()
  const isAuthenticated = useAuthStore((state) => state.accessToken !== null)
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4" data-testid="order-detail-page">
      <Link to="/orders" className="text-sm text-brand-primary">
        {t('customer.orders.detail.back')}
      </Link>
      {!isAuthenticated || id === undefined ? (
        <LoginRequired />
      ) : (
        <OrderDetailView orderId={id} supportSlot={<ContactSupportButton orderId={id} />} />
      )}
    </section>
  )
}

export default OrderDetailPage
