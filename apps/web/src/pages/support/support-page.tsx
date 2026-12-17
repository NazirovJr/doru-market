/**
 * `SupportPage` (DTJ-284) — `/support`: список своих обращений + вход в форму создания нового.
 * Тонкая композиция (`docs/architecture/clean-architecture.md` §5) — ноль бизнес-логики.
 *
 * Точка размещения в навигации НЕ зафиксирована ни в одном UX-документе явно (DTJ-284 «Риски») —
 * отдельный маршрут `/support` (не `/profile/support`, `/profile` тоже не существует в
 * `apps/web` на момент этого тикета, проверено) — простейший вариант, не блокирует реализацию.
 */
import type { ReactElement } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState } from '@dorutj/ui'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/api/auth-store'
import { ContactSupportButton } from '@/features/support/ui/ContactSupportButton'
import { MyTicketsList } from '@/features/support/ui/MyTicketsList'

const SupportPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((state) => state.accessToken !== null)
  if (!isAuthenticated) {
    // Гостю обращения недоступны (список и создание требуют аккаунт) — объясняем и ведём во вход.
    return (
      <section className="mx-auto w-full max-w-lg py-6" data-testid="support-page">
        <div data-testid="support-guest">
          <EmptyState
            t={t}
            titleKey="customer.support.guest_title"
            descriptionKey="customer.support.guest_description"
            ctaLabelKey="customer.support.guest_cta"
            onCtaClick={() => {
              void navigate('/login?intent=/support')
            }}
          />
        </div>
      </section>
    )
  }
  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-6 p-4" data-testid="support-page">
      <h1 className="text-lg font-semibold text-ink">{t('customer.support.page_title')}</h1>
      <ContactSupportButton />
      <MyTicketsList />
    </section>
  )
}

export default SupportPage
