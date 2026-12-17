import { useState, type ChangeEvent, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { USER_ROLES } from '@dorutj/contracts'
import { Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import type { useUsersFilters } from '../api/use-users'

type UsersFiltersState = ReturnType<typeof useUsersFilters>

export interface UsersFiltersFormProps {
  readonly filters: UsersFiltersState['filters']
  readonly setFilter: UsersFiltersState['setFilter']
  readonly resetFilters: UsersFiltersState['resetFilters']
}

export const UsersFiltersForm = ({
  filters,
  setFilter,
  resetFilters,
}: UsersFiltersFormProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [phoneDraft, setPhoneDraft] = useState(filters.phoneNumber ?? '')
  return (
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
  )
}
