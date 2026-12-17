/**
 * Критерий приёмки DTJ-350: прямой переход по URL чужого ролевого раздела не должен давать пустой
 * экран. Чужие маршруты физически не смонтированы (`role-routes.ts`), страница рендерится через
 * catch-all `admin/*` в `router.tsx`. Реальная защита — `@Roles` гварды API.
 */
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '@dorutj/i18n'
import { EmptyState } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'

export const ForbiddenPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  return (
    <section data-testid="admin-forbidden" className="mx-auto w-full max-w-md">
      <EmptyState
        t={t}
        titleKey="admin.forbidden.title"
        descriptionKey="admin.forbidden.message"
        ctaLabelKey="admin.forbidden.go_home"
        onCtaClick={() => {
          void navigate('/')
        }}
      />
    </section>
  )
}
