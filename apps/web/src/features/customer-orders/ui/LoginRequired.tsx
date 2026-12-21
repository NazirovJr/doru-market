import type { ReactElement } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '@dorutj/i18n'
import { Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'

/** Экран-заглушка для гостя: заказы и возвраты доступны только после входа. */
export const LoginRequired = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  return (
    <div className="flex flex-col items-center gap-4 p-4 text-center" data-testid="orders-unauthenticated">
      <p role="status" className="m-0 text-sm text-ink-muted">{t('customer.orders.unauthenticated')}</p>
      <Button onClick={() => { void navigate('/login') }}>{t('customer.orders.login_cta')}</Button>
    </div>
  )
}
