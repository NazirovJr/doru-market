// READ-ONLY экран, без форм/мутаций. Badge — построчная пометка (не общий баннер): список может расти новыми не-ENV ключами.
import { type ReactElement } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useT } from '@dorutj/i18n'
import { Badge } from '@dorutj/ui'
import type { PlatformSettingDto } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { adminRequest } from '@/shared/api/admin-client'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { PageShell } from '@/shared/ui/page-shell'

const PLATFORM_SETTINGS_PATH = '/platform-settings'
const PLATFORM_SETTINGS_QUERY_KEY = ['admin', 'platform-settings', 'list'] as const

interface ListResponse {
  readonly data: readonly PlatformSettingDto[]
}

export const PlatformSettingsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)

  const query = useQuery({
    queryKey: PLATFORM_SETTINGS_QUERY_KEY,
    queryFn: () => adminRequest<ListResponse>(PLATFORM_SETTINGS_PATH).then((r) => r.data),
  })

  const columns: readonly DataTableColumn<PlatformSettingDto>[] = [
    {
      key: 'key',
      header: t('admin.platform_settings.column.key'),
      render: (setting) => <code>{setting.key}</code>,
    },
    {
      key: 'value',
      header: t('admin.platform_settings.column.value'),
      render: (setting) => setting.currentValue,
    },
    {
      key: 'description',
      header: t('admin.platform_settings.column.description'),
      render: (setting) => t(setting.descriptionKey),
    },
    {
      key: 'redeploy',
      header: t('admin.platform_settings.column.redeploy'),
      render: () => (
        <span data-testid="platform-settings-redeploy-badge">
          <Badge tone="warning">{t('admin.platform_settings.requires_redeploy')}</Badge>
        </span>
      ),
    },
  ]

  return (
    <PageShell
      title={t('admin.platform_settings.title')}
      description={t('admin.platform_settings.description')}
      testId="platform-settings-page"
    >
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('admin.platform_settings.loading')}
        errorKey="admin.platform_settings.error"
      >
        <DataTable
          ariaLabel={t('admin.platform_settings.title')}
          columns={columns}
          rows={query.data ?? []}
          getRowKey={(setting) => setting.key}
          rowTestId="platform-settings-row"
        />
      </DataState>
    </PageShell>
  )
}
