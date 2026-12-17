import { useState, type ChangeEvent, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { STAFF_ROLE_VALUES, PLATFORM_ROLE_VALUES, type StaffRole, type PlatformRole } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { ALERT_BANNER_CLASS, FIELD_CLASS } from '@/shared/ui/classes'
import { useDeactivateUser, useChangeStaffRole, useGrantPlatformRole } from '../api/use-users'

export const DeactivatePanel = ({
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

export const ChangeRolePanel = ({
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

export const GrantPlatformRolePanel = ({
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
