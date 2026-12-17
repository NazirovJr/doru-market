import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '@dorutj/i18n'
import { EmptyState } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { useAuthStore } from '@/shared/auth/auth-store'

/** Экран для роли, у которой нет ни одного раздела админки: объяснение и выход вместо пустого экрана. */
export const NoAccessPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const navigate = useNavigate()
  const clearSession = useAuthStore((state) => state.clear)

  function handleLogout(): void {
    clearSession()
    void navigate('/login', { replace: true })
  }

  return (
    <section data-testid="admin-no-access" className="mx-auto flex min-h-[60vh] w-full max-w-md items-center">
      <EmptyState
        t={t}
        titleKey="admin.no_access.title"
        descriptionKey="admin.no_access.message"
        ctaLabelKey="admin.shell.logout"
        onCtaClick={handleLogout}
      />
    </section>
  )
}
