// Действия строки открывают инлайн-панель под строкой, а не модалку.
import { useEffect, useState, type ChangeEvent, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import {
  STAFF_ROLE_VALUES,
  PLATFORM_ROLE_VALUES,
  USER_ROLES,
  type StaffRole,
  type PlatformRole,
  type UserSummaryDto,
} from '@dorutj/contracts'
import { Badge, Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { ALERT_BANNER_CLASS, FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import {
  useUsers,
  useUsersFilters,
  useDeactivateUser,
  useChangeStaffRole,
  useGrantPlatformRole,
} from '../api/use-users'

type RowAction = 'none' | 'deactivate' | 'change-role' | 'grant-role'

export const UsersPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const { filters, setFilter, resetFilters } = useUsersFilters()
  const [phoneDraft, setPhoneDraft] = useState(filters.phoneNumber ?? '')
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
      <form
        className={FILTER_BAR_CLASS}
        data-testid="users-filters"
        onSubmit={(e) => {
          e.preventDefault()
          setFilter('phoneNumber', phoneDraft.trim() === '' ? undefined : phoneDraft.trim())
        }}
      >
        <label className={FIELD_CLASS}>
          {t('admin.users.filter.role')}
          <select
            value={filters.role ?? ''}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => {
              setFilter('role', e.target.value === '' ? undefined : e.target.value)
            }}
          >
            <option value="">{t('admin.users.filter.role_all')}</option>
            {USER_ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`admin.users.role.${role}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD_CLASS}>
          {t('admin.users.filter.phone_number')}
          <input
            value={phoneDraft}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setPhoneDraft(e.target.value)
            }}
          />
        </label>
        <label className={FIELD_CLASS}>
          {t('admin.users.filter.tenant_id')}
          <input
            value={filters.tenantId ?? ''}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setFilter('tenantId', e.target.value.trim() === '' ? undefined : e.target.value.trim())
            }}
          />
        </label>
        <Button type="submit" variant="primary">
          {t('admin.users.filter.apply')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setPhoneDraft('')
            resetFilters()
          }}
        >
          {t('admin.users.filter.reset')}
        </Button>
      </form>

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

const DeactivatePanel = ({
  userId,
  onDone,
}: {
  readonly userId: string
  readonly onDone: () => void
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const mutation = useDeactivateUser()
  return (
    <div data-testid="deactivate-confirm-row" className="flex flex-col items-start gap-3">
      <p>{t('admin.users.deactivate.confirm_prompt')}</p>
      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => {
          mutation.mutate(userId, { onSuccess: onDone })
        }}
      >
        {t('admin.users.deactivate.confirm')}
      </button>
      {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
    </div>
  )
}

const ChangeRolePanel = ({
  userId,
  onDone,
}: {
  readonly userId: string
  readonly onDone: () => void
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const mutation = useChangeStaffRole()
  const [role, setRole] = useState<StaffRole>(STAFF_ROLE_VALUES[0])
  return (
    <div data-testid="change-role-row" className="flex flex-col items-start gap-3">
      <label className={FIELD_CLASS}>
        {t('admin.users.change_role.select_label')}
        <select
          value={role}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            setRole(e.target.value as StaffRole)
          }}
        >
          {STAFF_ROLE_VALUES.map((value) => (
            <option key={value} value={value}>
              {t(`admin.users.role.${value}`)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => {
          mutation.mutate({ userId, newRole: role }, { onSuccess: onDone })
        }}
      >
        {t('admin.users.change_role.submit')}
      </button>
      {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
    </div>
  )
}

const GRANT_REASON_MIN_LENGTH = 10

const GrantPlatformRolePanel = ({
  userId,
  onDone,
}: {
  readonly userId: string
  readonly onDone: () => void
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const mutation = useGrantPlatformRole()
  const [role, setRole] = useState<PlatformRole>(PLATFORM_ROLE_VALUES[0])
  const [reason, setReason] = useState('')
  const reasonValid = reason.trim().length >= GRANT_REASON_MIN_LENGTH
  return (
    <div data-testid="grant-platform-role-row" className="flex flex-col items-start gap-3">
      <p role="alert" data-testid="grant-platform-role-warning" className={ALERT_BANNER_CLASS}>
        {t('admin.users.grant_platform_role.warning')}
      </p>
      <label className={FIELD_CLASS}>
        {t('admin.users.grant_platform_role.select_label')}
        <select
          value={role}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            setRole(e.target.value as PlatformRole)
          }}
        >
          {PLATFORM_ROLE_VALUES.map((value) => (
            <option key={value} value={value}>
              {t(`admin.users.role.${value}`)}
            </option>
          ))}
        </select>
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.users.grant_platform_role.reason_label')}
        <textarea
          value={reason}
          onChange={(e) => {
            setReason(e.target.value)
          }}
          required
        />
      </label>
      <button
        type="button"
        disabled={!reasonValid || mutation.isPending}
        onClick={() => {
          mutation.mutate({ userId, role, reason: reason.trim() }, { onSuccess: onDone })
        }}
      >
        {t('admin.users.grant_platform_role.submit')}
      </button>
      {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
    </div>
  )
}
