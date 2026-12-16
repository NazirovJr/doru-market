import { type ReactElement } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDate } from '@/shared/lib/format'
import { LINK_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { PageShell } from '@/shared/ui/page-shell'
import { useTenantsList } from '../api/use-tenants'

export const TenantsListPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const query = useTenantsList()
  const tenants = query.data ?? []

  const columns: readonly DataTableColumn<(typeof tenants)[number]>[] = [
    {
      key: 'brandName',
      header: t('admin.tenants.column.brand_name'),
      render: (tenant) => (
        <Link className={LINK_CLASS} to={`/admin/tenants/${tenant.id}`}>
          {tenant.brandName}
        </Link>
      ),
    },
    { key: 'slug', header: t('admin.tenants.column.slug'), render: (tenant) => tenant.slug },
    {
      key: 'domain',
      header: t('admin.tenants.column.domain'),
      render: (tenant) => tenant.customDomain ?? '—',
    },
    {
      key: 'createdAt',
      header: t('admin.tenants.column.created_at'),
      render: (tenant) => formatIsoDate(tenant.createdAt),
    },
  ]

  return (
    <PageShell title={t('admin.tenants.title')} testId="tenants-list-page">
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('admin.tenants.loading')}
        errorKey="admin.tenants.error"
      >
        <DataTable
          ariaLabel={t('admin.tenants.title')}
          columns={columns}
          rows={tenants}
          getRowKey={(tenant) => tenant.id}
          rowTestId="tenant-row"
        />
      </DataState>
    </PageShell>
  )
}
