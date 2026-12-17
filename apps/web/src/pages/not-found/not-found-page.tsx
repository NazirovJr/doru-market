import type { ReactElement } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState } from '@dorutj/ui'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'

/** Страница неизвестного адреса: внутри `AppLayout` (шапка остаётся), путь на главную одной кнопкой. */
const NotFoundPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  return (
    <section className="mx-auto w-full max-w-lg py-8" data-testid="not-found-page">
      <EmptyState
        t={t}
        titleKey="web.not_found.title"
        descriptionKey="web.not_found.description"
        ctaLabelKey="web.not_found.cta"
        onCtaClick={() => {
          void navigate('/')
        }}
      />
    </section>
  )
}

export default NotFoundPage
