// Действия строки открывают инлайн-панель под строкой, а не модалку.
import { useEffect, useState, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import type { UserSummaryDto } from '@dorutj/contracts'
import { Badge } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { useUsers, useUsersFilters } from '../api/use-users'
import { ChangeRolePanel, DeactivatePanel, GrantPlatformRolePanel } from './users-action-panels'
import { UsersFiltersForm } from './users-filters-form'

type RowAction = 'none' | 'deactivate' | 'change-role' | 'grant-role'

export const UsersPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { filters, setFilter, resetFilters } = useUsersFilters()
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly UserSummaryDto[]>([])
  const [openAction, setOpenAction] = useState<{ readonly userId: string; readonly action: RowAction }>({
    userId: '',
    action: 'none',
  })

  const query = useUsers(filters, cursor)

  useEffect(() => {
    setCursor(null)
    setItems([])
  }, [filters])

  useEffect(() => {
    if (query.data === undefined) return
    setItems((prev) => (cursor === null ? query.data.items : [...prev, ...query.data.items]))
  }, [query.data])

  function toggleAction(userId: string, action: RowAction): void {
    setOpenAction((prev) =>
      prev.userId === userId && prev.action === action ? { userId: '', action: 'none' } : { userId, action },
    )
  }

  function loadMore(): void {
    if (query.data?.nextCursor != null) {
      setCursor(query.data.nextCursor)
    }
  }

  const columns: readonly DataTableColumn<UserSummaryDto>[] = [
    { key: 'phone', header: t('admin.users.column.phone_number'), render: (user) => user.phoneNumber ?? '—' },
    {
      key: 'role',
      header: t('admin.users.column.role'),
      render: (user) => t(`admin.users.role.${user.role}`),
    },
    { key: 'tenant', header: t('admin.users.column.tenant_id'), render: (user) => user.tenantId },
    {
      key: 'status',
      header: t('admin.users.column.status'),
      render: (user) => (
        <Badge tone={user.isActive ? 'success' : 'neutral'}>
          {user.isActive ? t('admin.users.status.active') : t('admin.users.status.inactive')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('admin.users.column.actions'),
      render: (user) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!user.isActive}
            onClick={() => {
              toggleAction(user.id, 'deactivate')
            }}
          >
            {t('admin.users.action.deactivate')}
          </button>
          <button
            type="button"
            onClick={() => {
              toggleAction(user.id, 'change-role')
            }}
          >
            {t('admin.users.action.change_role')}
          </button>
          <button
            type="button"
            onClick={() => {
              toggleAction(user.id, 'grant-role')
            }}
          >
            {t('admin.users.action.grant_platform_role')}
          </button>
        </div>
      ),
    },
  ]

  function renderActionPanel(user: UserSummaryDto): ReactElement | null {
    if (openAction.userId !== user.id) return null
    const done = (): void => {
      setOpenAction({ userId: '', action: 'none' })
    }
    if (openAction.action === 'deactivate') return <DeactivatePanel userId={user.id} onDone={done} />
    if (openAction.action === 'change-role') return <ChangeRolePanel userId={user.id} onDone={done} />
    if (openAction.action === 'grant-role') return <GrantPlatformRolePanel userId={user.id} onDone={done} />
    return null
  }

  return (
    <PageShell title={t('admin.users.title')} testId="users-page">
      <UsersFiltersForm filters={filters} setFilter={setFilter} resetFilters={resetFilters} />

      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.users.loading')}
        errorKey="admin.users.error"
        emptyKey="admin.users.empty"
      >
        <DataTable
          ariaLabel={t('admin.users.title')}
          columns={columns}
          rows={items}
          getRowKey={(user) => user.id}
          rowTestId="user-row"
          renderExpanded={renderActionPanel}
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.users.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}
