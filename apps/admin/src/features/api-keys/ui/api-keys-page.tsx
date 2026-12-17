import { useState, type ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Badge, Button, Input, Select, Switch } from '@dorutj/ui'
import type {
  PharmacyAccountAdminSummaryDto,
  PharmacyApiKeyCreatedDto,
  PharmacyApiKeySummaryDto,
} from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDateTime } from '@/shared/lib/format'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { PageShell } from '@/shared/ui/page-shell'
import {
  useCreatePharmacyApiKey,
  useOwnPharmacies,
  usePharmacyApiKeys,
  useRevokePharmacyApiKey,
  useRotatePharmacyApiKey,
  useSetPharmacyApiKeyMtls,
} from '../api/use-pharmacy-api-keys'
import { ApiKeyCreatedModal } from './api-key-created-modal'

function resolvePharmacyId(
  explicit: string | null,
  items: readonly PharmacyAccountAdminSummaryDto[],
): string | null {
  return explicit ?? items[0]?.id ?? null
}

export const ApiKeysPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const pharmaciesQuery = useOwnPharmacies()
  const [pharmacyId, setPharmacyId] = useState<string | null>(null)
  const [created, setCreated] = useState<PharmacyApiKeyCreatedDto | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)

  const items = pharmaciesQuery.data ?? []
  const selectedPharmacyId = resolvePharmacyId(pharmacyId, items)
  const keysQuery = usePharmacyApiKeys(selectedPharmacyId)

  return (
    <PageShell
      title={t('admin.api_keys.title')}
      testId="api-keys-page"
      actions={<CreateApiKeyButton pharmacyId={selectedPharmacyId} onCreated={setCreated} />}
    >
      <div className="max-w-sm">
        <PharmacySelect items={items} value={selectedPharmacyId} onChange={setPharmacyId} />
      </div>

      <DataState
        isLoading={keysQuery.isLoading}
        error={keysQuery.error}
        onRetry={() => void keysQuery.refetch()}
        isEmpty={(keysQuery.data ?? []).length === 0 && selectedPharmacyId !== null}
        loadingLabel={t('admin.api_keys.loading')}
        errorKey="admin.api_keys.error"
        emptyKey="admin.api_keys.empty"
      >
        <ApiKeysTable
          items={keysQuery.data ?? []}
          pharmacyId={selectedPharmacyId ?? ''}
          revokingId={revokingId}
          onToggleRevoke={setRevokingId}
          onRotated={setCreated}
        />
      </DataState>

      <ApiKeyCreatedModal
        created={created}
        onClose={() => {
          setCreated(null)
        }}
      />
    </PageShell>
  )
}

interface PharmacySelectProps {
  readonly items: readonly PharmacyAccountAdminSummaryDto[]
  readonly value: string | null
  readonly onChange: (value: string) => void
}

const PharmacySelect = ({ items, value, onChange }: PharmacySelectProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <Select
      label={t('admin.api_keys.pharmacy_select_label')}
      value={value}
      onChange={onChange}
      options={items.map((p) => ({ value: p.id, label: p.name }))}
    />
  )
}

interface CreateApiKeyButtonProps {
  readonly pharmacyId: string | null
  readonly onCreated: (created: PharmacyApiKeyCreatedDto) => void
}

const CreateApiKeyButton = ({ pharmacyId, onCreated }: CreateApiKeyButtonProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const createMutation = useCreatePharmacyApiKey(pharmacyId ?? '')

  return (
    <>
      <Button
        variant="primary"
        disabled={pharmacyId === null || createMutation.isPending}
        onClick={() => {
          createMutation.mutate(undefined, { onSuccess: onCreated })
        }}
      >
        {t('admin.api_keys.action.create')}
      </Button>
      {createMutation.isError ? (
        <p role="alert" className="w-full text-sm text-danger-text">
          {t('admin.api_keys.create.error')}
        </p>
      ) : null}
    </>
  )
}

interface ApiKeysTableProps {
  readonly items: readonly PharmacyApiKeySummaryDto[]
  readonly pharmacyId: string
  readonly revokingId: string | null
  readonly onToggleRevoke: (keyId: string | null) => void
  readonly onRotated: (created: PharmacyApiKeyCreatedDto) => void
}

const ApiKeysTable = ({
  items,
  pharmacyId,
  revokingId,
  onToggleRevoke,
  onRotated,
}: ApiKeysTableProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const columns: readonly DataTableColumn<PharmacyApiKeySummaryDto>[] = [
    { key: 'prefix', header: t('admin.api_keys.column.key_prefix'), render: (item) => item.keyPrefix },
    {
      key: 'status',
      header: t('admin.api_keys.column.status'),
      render: (item) => (
        <Badge tone={item.isActive ? 'success' : 'neutral'}>
          {item.isActive ? t('admin.api_keys.status.active') : t('admin.api_keys.status.revoked')}
        </Badge>
      ),
    },
    {
      key: 'mtls',
      header: t('admin.api_keys.column.mtls'),
      render: (item) => <MtlsSwitch item={item} pharmacyId={pharmacyId} />,
    },
    {
      key: 'lastUsed',
      header: t('admin.api_keys.column.last_used_at'),
      render: (item) => (item.lastUsedAt === null ? '—' : formatIsoDateTime(item.lastUsedAt)),
    },
    {
      key: 'createdAt',
      header: t('admin.api_keys.column.created_at'),
      render: (item) => formatIsoDateTime(item.createdAt),
    },
    {
      key: 'actions',
      header: t('admin.api_keys.column.actions'),
      render: (item) => (
        <ApiKeyActions
          item={item}
          pharmacyId={pharmacyId}
          onToggleRevoke={() => {
            onToggleRevoke(revokingId === item.id ? null : item.id)
          }}
          onRotated={onRotated}
        />
      ),
    },
  ]
  return (
    <DataTable
      ariaLabel={t('admin.api_keys.title')}
      columns={columns}
      rows={items}
      getRowKey={(item) => item.id}
      rowTestId="api-key-row"
      expandedTestId="revoke-confirm-row"
      renderExpanded={(item) =>
        revokingId === item.id ? (
          <RevokeConfirm
            keyId={item.id}
            pharmacyId={pharmacyId}
            onDone={() => {
              onToggleRevoke(null)
            }}
          />
        ) : null
      }
    />
  )
}

const MtlsSwitch = ({
  item,
  pharmacyId,
}: {
  readonly item: PharmacyApiKeySummaryDto
  readonly pharmacyId: string
}): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const mtlsMutation = useSetPharmacyApiKeyMtls(pharmacyId)
  return (
    <Switch
      label={t('admin.api_keys.column.mtls')}
      checked={item.requireMtls}
      disabled={!item.isActive || mtlsMutation.isPending}
      onChange={(checked) => {
        mtlsMutation.mutate({ keyId: item.id, requireMtls: checked })
      }}
    />
  )
}

interface ApiKeyActionsProps {
  readonly item: PharmacyApiKeySummaryDto
  readonly pharmacyId: string
  readonly onToggleRevoke: () => void
  readonly onRotated: (created: PharmacyApiKeyCreatedDto) => void
}

const ApiKeyActions = ({ item, pharmacyId, onToggleRevoke, onRotated }: ApiKeyActionsProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const rotateMutation = useRotatePharmacyApiKey(pharmacyId)
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={!item.isActive || rotateMutation.isPending}
          onClick={() => {
            rotateMutation.mutate(item.id, { onSuccess: onRotated })
          }}
        >
          {t('admin.api_keys.action.rotate')}
        </Button>
        <Button variant="danger" disabled={!item.isActive} onClick={onToggleRevoke}>
          {t('admin.api_keys.action.revoke')}
        </Button>
      </div>
      {rotateMutation.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {t('admin.api_keys.rotate.error')}
        </p>
      ) : null}
    </div>
  )
}

interface RevokeConfirmProps {
  readonly keyId: string
  readonly pharmacyId: string
  readonly onDone: () => void
}

const RevokeConfirm = ({ keyId, pharmacyId, onDone }: RevokeConfirmProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const revokeMutation = useRevokePharmacyApiKey(pharmacyId)
  const [reason, setReason] = useState('')

  return (
    <div className="flex max-w-md flex-col items-start gap-3">
      <Input
        label={t('admin.api_keys.revoke.reason_label')}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value)
        }}
      />
      <Button
        variant="danger"
        disabled={reason.trim().length === 0 || revokeMutation.isPending}
        onClick={() => {
          revokeMutation.mutate({ keyId, reason: reason.trim() }, { onSuccess: onDone })
        }}
      >
        {t('admin.api_keys.revoke.confirm')}
      </Button>
      {revokeMutation.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {t('admin.api_keys.revoke.error')}
        </p>
      ) : null}
    </div>
  )
}
