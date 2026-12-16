/**
 * `FeatureFlagsPage` — экран `/admin/feature-flags`: таблица флагов (флаг/скоуп/тенант/`isEnabled`/
 * `rolloutPercentage`) + форма добавления. Тенант в форме — текстовый UUID, а не `Select`: у API нет
 * списка тенантов для не-супер-админских вызовов этого экрана.
 */
import { useState, type ChangeEvent, type ReactElement, type SyntheticEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import {
  FEATURE_FLAG_SCOPE_VALUES,
  type FeatureFlagDto,
  type FeatureFlagScope,
  type UpsertFeatureFlagDto,
} from '@dorutj/contracts'
import { Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { FIELD_CLASS, FILTER_BAR_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { PageShell } from '@/shared/ui/page-shell'
import { adminRequest } from '@/shared/api/admin-client'

const FEATURE_FLAGS_PATH = '/feature-flags'
const FEATURE_FLAGS_QUERY_KEY = ['admin', 'feature-flags', 'list'] as const
const LIST_LIMIT = '100'
const MIN_ROLLOUT_PERCENTAGE = 0
const MAX_ROLLOUT_PERCENTAGE = 100

interface ListResponse {
  readonly data: readonly FeatureFlagDto[]
}
interface ItemResponse {
  readonly data: FeatureFlagDto
}

function jsonRequestInit(method: 'POST' | 'PATCH', body: UpsertFeatureFlagDto): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

interface UpsertFields {
  readonly flagKey: string
  readonly scope: FeatureFlagScope
  readonly tenantId: string | null
  readonly isEnabled: boolean
  readonly rolloutPercentage: number
}

/** `exactOptionalPropertyTypes` — `tenantId` ОПУЩЕН целиком для `scope='global'`, не `undefined`. */
function toUpsertBody(fields: UpsertFields): UpsertFeatureFlagDto {
  return {
    flagKey: fields.flagKey,
    scope: fields.scope,
    isEnabled: fields.isEnabled,
    rolloutPercentage: fields.rolloutPercentage,
    ...(fields.tenantId !== null && { tenantId: fields.tenantId }),
  }
}

export const FeatureFlagsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const queryClient = useQueryClient()
  const [isAdding, setIsAdding] = useState(false)

  const query = useQuery({
    queryKey: FEATURE_FLAGS_QUERY_KEY,
    queryFn: () =>
      adminRequest<ListResponse>(`${FEATURE_FLAGS_PATH}?limit=${LIST_LIMIT}`).then((r) => r.data),
  })

  const upsertMutation = useMutation({
    mutationFn: (input: { readonly id?: string; readonly fields: UpsertFields }) => {
      const body = toUpsertBody(input.fields)
      return input.id === undefined
        ? adminRequest<ItemResponse>(FEATURE_FLAGS_PATH, jsonRequestInit('POST', body))
        : adminRequest<ItemResponse>(`${FEATURE_FLAGS_PATH}/${input.id}`, jsonRequestInit('PATCH', body))
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: FEATURE_FLAGS_QUERY_KEY })
    },
  })

  function handleToggle(flag: FeatureFlagDto): void {
    upsertMutation.mutate({ id: flag.id, fields: { ...flag, isEnabled: !flag.isEnabled } })
  }

  function handleRolloutChange(flag: FeatureFlagDto, rolloutPercentage: number): void {
    upsertMutation.mutate({ id: flag.id, fields: { ...flag, rolloutPercentage } })
  }

  function handleCreate(fields: UpsertFields): void {
    upsertMutation.mutate({ fields })
    setIsAdding(false)
  }

  const columns: readonly DataTableColumn<FeatureFlagDto>[] = [
    { key: 'flagKey', header: t('admin.feature_flags.column.flag_key'), render: (flag) => flag.flagKey },
    {
      key: 'scope',
      header: t('admin.feature_flags.column.scope'),
      render: (flag) => t(`admin.feature_flags.scope.${flag.scope}`),
    },
    { key: 'tenant', header: t('admin.feature_flags.column.tenant'), render: (flag) => flag.tenantId ?? '—' },
    {
      key: 'enabled',
      header: t('admin.feature_flags.column.enabled'),
      render: (flag) => (
        <input
          type="checkbox"
          role="switch"
          className="size-5 accent-primary"
          checked={flag.isEnabled}
          onChange={() => {
            handleToggle(flag)
          }}
          aria-label={t('admin.feature_flags.column.enabled')}
        />
      ),
    },
    {
      key: 'rollout',
      header: t('admin.feature_flags.column.rollout'),
      render: (flag) => <RolloutInput flag={flag} onChange={handleRolloutChange} t={t} />,
    },
  ]

  return (
    <PageShell
      title={t('admin.feature_flags.title')}
      testId="feature-flags-page"
      actions={
        isAdding ? undefined : (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setIsAdding(true)
            }}
          >
            {t('admin.feature_flags.add_button')}
          </Button>
        )
      }
    >
      {isAdding ? (
        <NewFeatureFlagForm
          onSubmit={handleCreate}
          onCancel={() => {
            setIsAdding(false)
          }}
          t={t}
        />
      ) : null}
      <DataState
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        loadingLabel={t('admin.feature_flags.loading')}
        errorKey="admin.feature_flags.error"
      >
        <DataTable
          ariaLabel={t('admin.feature_flags.title')}
          columns={columns}
          rows={query.data ?? []}
          getRowKey={(flag) => flag.id}
          rowTestId="feature-flag-row"
        />
      </DataState>
    </PageShell>
  )
}

interface RolloutInputProps {
  readonly flag: FeatureFlagDto
  readonly onChange: (flag: FeatureFlagDto, rolloutPercentage: number) => void
  readonly t: TranslateFunction
}

const RolloutInput = ({ flag, onChange, t }: RolloutInputProps): ReactElement => {
  const [rolloutDraft, setRolloutDraft] = useState(String(flag.rolloutPercentage))

  function commitRollout(): void {
    const parsed = Number(rolloutDraft)
    if (Number.isInteger(parsed) && parsed >= MIN_ROLLOUT_PERCENTAGE && parsed <= MAX_ROLLOUT_PERCENTAGE) {
      onChange(flag, parsed)
    } else {
      setRolloutDraft(String(flag.rolloutPercentage))
    }
  }

  return (
    <input
      type="number"
      min={MIN_ROLLOUT_PERCENTAGE}
      max={MAX_ROLLOUT_PERCENTAGE}
      value={rolloutDraft}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        setRolloutDraft(event.target.value)
      }}
      onBlur={commitRollout}
      aria-label={t('admin.feature_flags.column.rollout')}
    />
  )
}

interface NewFeatureFlagFormProps {
  readonly onSubmit: (fields: UpsertFields) => void
  readonly onCancel: () => void
  readonly t: TranslateFunction
}

const NewFeatureFlagForm = ({ onSubmit, onCancel, t }: NewFeatureFlagFormProps): ReactElement => {
  const [flagKey, setFlagKey] = useState('')
  const [scope, setScope] = useState<FeatureFlagScope>('global')
  const [tenantId, setTenantId] = useState('')

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    onSubmit({
      flagKey,
      scope,
      tenantId: scope === 'tenant' ? tenantId : null,
      isEnabled: false,
      rolloutPercentage: MAX_ROLLOUT_PERCENTAGE,
    })
  }

  return (
    <form onSubmit={handleSubmit} data-testid="new-feature-flag-form" className={FILTER_BAR_CLASS}>
      <label className={FIELD_CLASS}>
        {t('admin.feature_flags.form.flag_key_label')}
        <input
          value={flagKey}
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            setFlagKey(e.target.value)
          }}
          required
        />
      </label>
      <label className={FIELD_CLASS}>
        {t('admin.feature_flags.form.scope_label')}
        <select
          value={scope}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            setScope(e.target.value as FeatureFlagScope)
          }}
        >
          {FEATURE_FLAG_SCOPE_VALUES.map((value) => (
            <option key={value} value={value}>
              {t(`admin.feature_flags.scope.${value}`)}
            </option>
          ))}
        </select>
      </label>
      {scope === 'tenant' ? (
        <label className={FIELD_CLASS}>
          {t('admin.feature_flags.form.tenant_id_label')}
          <input
            value={tenantId}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setTenantId(e.target.value)
            }}
            required
          />
        </label>
      ) : null}
      <Button type="submit" variant="primary">
        {t('admin.feature_flags.form.submit')}
      </Button>
      <Button type="button" variant="secondary" onClick={onCancel}>
        {t('admin.feature_flags.form.cancel')}
      </Button>
    </form>
  )
}
