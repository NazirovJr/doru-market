// Подтверждение деактивации — инлайн-панель под строкой, как в users-page.tsx.
import { useEffect, useState, type ChangeEvent, type ReactElement, type SubmitEvent } from 'react'
import { useT } from '@dorutj/i18n'
import {
  STAFF_ACCOUNT_ROLE_VALUES,
  type StaffAccountRole,
  type StaffAccountSummaryDto,
} from '@dorutj/contracts'
import { Badge, Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import { EntityLabel } from '@/shared/ui/entity-label'
import { usePharmacyNames } from '@/shared/api/use-name-lookups'
import { getCurrentChainId } from '@/shared/auth/current-role'
import {
  useStaffAccounts,
  useDeactivateStaffAccount,
  useCreateStaffAccount,
  useProvisionCourierRetry,
  StaffAccountCreatePartialError,
} from '../api/use-staff-accounts'

const PHONE_PREFIX = '+992'
const PHONE_DIGITS_REQUIRED = 9

function toE164(digits: string): string {
  return `${PHONE_PREFIX}${digits.replace(/\D/g, '').slice(0, PHONE_DIGITS_REQUIRED)}`
}

export const StaffAccountsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [chainId] = useState<string | null>(() => getCurrentChainId())
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly StaffAccountSummaryDto[]>([])
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null)

  const query = useStaffAccounts(cursor)
  const pharmacyName = usePharmacyNames()

  useEffect(() => {
    if (query.data === undefined) return
    setItems((prev) => (cursor === null ? query.data.items : [...prev, ...query.data.items]))
  }, [query.data])

  function loadMore(): void {
    if (query.data?.nextCursor != null) {
      setCursor(query.data.nextCursor)
    }
  }

  const columns: readonly DataTableColumn<StaffAccountSummaryDto>[] = [
    { key: 'fullName', header: t('admin.staff.column.full_name'), render: (item) => item.fullName ?? '—' },
    { key: 'phone', header: t('admin.staff.column.phone_number'), render: (item) => item.phoneNumber ?? '—' },
    {
      key: 'role',
      header: t('admin.staff.column.role'),
      render: (item) => t(`admin.staff.role.${item.role}`),
    },
    {
      key: 'pharmacy',
      header: t('admin.staff.column.pharmacy'),
      render: (item) => (
        <EntityLabel
          id={item.pharmacyId}
          name={item.pharmacyId === null ? undefined : pharmacyName(item.pharmacyId)}
        />
      ),
    },
    {
      key: 'status',
      header: t('admin.staff.column.status'),
      render: (item) => (
        <Badge tone={item.isActive ? 'success' : 'neutral'}>
          {item.isActive ? t('admin.staff.status.active') : t('admin.staff.status.inactive')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('admin.staff.column.actions'),
      render: (item) => (
        <StaffAccountActions
          item={item}
          onToggleDeactivate={() => {
            setDeactivatingId((prev) => (prev === item.id ? null : item.id))
          }}
        />
      ),
    },
  ]

  return (
    <PageShell title={t('admin.staff.title')} testId="staff-accounts-page">
      <CreateStaffAccountForm chainId={chainId} />
      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.staff.loading')}
        errorKey="admin.staff.error"
        emptyKey="admin.staff.empty"
      >
        <DataTable
          ariaLabel={t('admin.staff.title')}
          columns={columns}
          rows={items}
          getRowKey={(item) => item.id}
          rowTestId="staff-account-row"
          renderExpanded={(item) =>
            deactivatingId === item.id ? (
              <DeactivateConfirm
                item={item}
                onDone={() => {
                  setDeactivatingId(null)
                }}
              />
            ) : null
          }
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.staff.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}

interface StaffAccountActionsProps {
  readonly item: StaffAccountSummaryDto
  readonly onToggleDeactivate: () => void
}

const StaffAccountActions = ({ item, onToggleDeactivate }: StaffAccountActionsProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const retryMutation = useProvisionCourierRetry()
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!item.isActive} onClick={onToggleDeactivate}>
        {t('admin.staff.action.deactivate')}
      </button>
      {item.role === 'courier' && item.courierProvisioned === false ? (
        <button
          type="button"
          disabled={retryMutation.isPending}
          onClick={() => {
            retryMutation.mutate(item.id)
          }}
        >
          {t('admin.staff.action.retry_provision_courier')}
        </button>
      ) : null}
    </div>
  )
}

const DeactivateConfirm = ({
  item,
  onDone,
}: {
  readonly item: StaffAccountSummaryDto
  readonly onDone: () => void
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const deactivateMutation = useDeactivateStaffAccount()
  return (
    <div data-testid="deactivate-confirm-row" className="flex flex-col items-start gap-3">
      <p>{t('admin.staff.deactivate.confirm_prompt')}</p>
      <button
        type="button"
        disabled={deactivateMutation.isPending}
        onClick={() => {
          deactivateMutation.mutate(item.id, { onSuccess: onDone })
        }}
      >
        {t('admin.staff.deactivate.confirm')}
      </button>
      {deactivateMutation.isError ? <p role="alert">{deactivateMutation.error.message}</p> : null}
    </div>
  )
}

const CreateStaffAccountForm = ({ chainId }: { readonly chainId: string | null }): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const mutation = useCreateStaffAccount()
  const [digits, setDigits] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<StaffAccountRole>(STAFF_ACCOUNT_ROLE_VALUES[0])
  const [pharmacyId, setPharmacyId] = useState('')

  const isValid = digits.length === PHONE_DIGITS_REQUIRED && fullName.trim().length > 0 && chainId !== null

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!isValid) return
    mutation.mutate(
      {
        phone: toE164(digits),
        fullName: fullName.trim(),
        role,
        chainId,
        ...(role === 'pharmacist' && pharmacyId.trim() !== '' ? { pharmacyId: pharmacyId.trim() } : {}),
      },
      {
        onSuccess: () => {
          setDigits('')
          setFullName('')
          setPharmacyId('')
        },
      },
    )
  }

  return (
    <form data-testid="create-staff-account-form" onSubmit={handleSubmit} className={FILTER_BAR_CLASS}>
      <label className={FIELD_CLASS}>
        {t('admin.staff.create.phone_label')}
        <span className="flex items-center gap-2">
          <span>{PHONE_PREFIX}</span>
          <input
            inputMode="numeric"
            value={digits}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setDigits(e.target.value.replace(/\D/g, '').slice(0, PHONE_DIGITS_REQUIRED))
            }}
          />
        </span>
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.staff.create.full_name_label')}
        <input
          value={fullName}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            setFullName(e.target.value)
          }}
        />
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.staff.create.role_label')}
        <select
          value={role}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            setRole(e.target.value as StaffAccountRole)
          }}
        >
          {STAFF_ACCOUNT_ROLE_VALUES.map((value) => (
            <option key={value} value={value}>
              {t(`admin.staff.role.${value}`)}
            </option>
          ))}
        </select>
      </label>
      {role === 'pharmacist' ? (
        <label className={FIELD_CLASS}>
          {t('admin.staff.create.pharmacy_label')}
          <input
            value={pharmacyId}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setPharmacyId(e.target.value)
            }}
          />
        </label>
      ) : null}
      <Button type="submit" variant="primary" disabled={!isValid || mutation.isPending}>
        {t('admin.staff.create.submit')}
      </Button>
      {mutation.isError ? (
        <p role="alert" className="w-full text-sm text-danger-text">
          {mutation.error instanceof StaffAccountCreatePartialError
            ? t('admin.staff.create.partial_error')
            : t('admin.staff.create.error')}
        </p>
      ) : null}
    </form>
  )
}
