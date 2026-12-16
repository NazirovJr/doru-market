import type { ReactElement } from 'react'
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router'
import { EmptyState } from '@dorutj/ui'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'

const HTTP_STATUS_NOT_FOUND = 404

/** `errorElement` корневого маршрута: 404 роутера и непойманные ошибки рендера вместо дефолтной страницы React Router. */
export const RouteErrorPage = (): ReactElement => {
  const error = useRouteError()
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  const notFound = isRouteErrorResponse(error) && error.status === HTTP_STATUS_NOT_FOUND
  return (
    <main className="mx-auto w-full max-w-lg p-4 py-12" data-testid="route-error-page">
      <EmptyState
        t={t}
        titleKey={notFound ? 'web.not_found.title' : 'web.error.title'}
        descriptionKey={notFound ? 'web.not_found.description' : 'ux.error.generic_500'}
        ctaLabelKey="web.not_found.cta"
        onCtaClick={() => {
          void navigate('/')
        }}
      />
    </main>
  )
}
