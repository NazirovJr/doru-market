import { useState, type ChangeEvent, type ReactElement, type SyntheticEvent } from 'react'
import { Link } from 'react-router'
import { useT } from '@dorutj/i18n'
import { Button } from '@dorutj/ui'
import type { FinanceEscrowLedgerEntryDto } from '@dorutj/contracts'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDateTime, formatSomoni } from '@/shared/lib/format'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { FIELD_CLASS, FILTER_BAR_CLASS, LINK_CLASS } from '@/shared/ui/classes'
import { PageShell } from '@/shared/ui/page-shell'
import { useEscrowLedger } from '../api/use-finance-ledger'

export const EscrowLedgerPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [orderIdDraft, setOrderIdDraft] = useState('')
  const [orderId, setOrderId] = useState<string | undefined>(undefined)
  const query = useEscrowLedger(orderId)

  function handleSearch(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    setOrderId(orderIdDraft.trim() === '' ? undefined : orderIdDraft.trim())
  }

  const columns: readonly DataTableColumn<FinanceEscrowLedgerEntryDto>[] = [
    {
      key: 'entryType',
      header: t('admin.finance.escrow_ledger.column.entry_type'),
      render: (entry) => t(`admin.finance.escrow_ledger.entry_type.${entry.entryType}`),
    },
    {
      key: 'direction',
      header: t('admin.finance.escrow_ledger.column.direction'),
      render: (entry) => t(`admin.finance.escrow_ledger.direction.${entry.direction}`),
    },
    {
      key: 'amount',
      header: t('admin.finance.escrow_ledger.column.amount'),
      align: 'end',
      render: (entry) => formatSomoni(entry.amountDiram),
    },
    {
      key: 'createdAt',
      header: t('admin.finance.escrow_ledger.column.created_at'),
      render: (entry) => formatIsoDateTime(entry.createdAt),
    },
    {
      key: 'order',
      header: t('admin.finance.escrow_ledger.column.order'),
      render: (entry) => (
        <Link className={LINK_CLASS} to={`/admin/orders/${entry.orderId}`}>
          {entry.orderId}
        </Link>
      ),
    },
  ]

  return (
    <PageShell title={t('admin.finance.escrow_ledger.title')} testId="escrow-ledger-page">
      <form className={FILTER_BAR_CLASS} data-testid="escrow-ledger-search" onSubmit={handleSearch}>
        <label className={FIELD_CLASS}>
          {t('admin.finance.escrow_ledger.search_label')}
          <input
            value={orderIdDraft}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setOrderIdDraft(e.target.value)
            }}
          />
        </label>
        <Button type="submit" variant="primary">
          {t('admin.finance.escrow_ledger.search_submit')}
        </Button>
      </form>

      {orderId === undefined ? (
        <p className="text-sm text-ink-muted">{t('admin.finance.escrow_ledger.search_hint')}</p>
      ) : (
        <DataState
          isLoading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          isEmpty={(query.data ?? []).length === 0}
          loadingLabel={t('admin.finance.loading')}
          errorKey="admin.finance.error"
          emptyKey="admin.finance.escrow_ledger.empty"
        >
          <DataTable
            ariaLabel={t('admin.finance.escrow_ledger.title')}
            columns={columns}
            rows={query.data ?? []}
            getRowKey={(_, index) => String(index)}
            rowTestId="escrow-ledger-row"
          />
        </DataState>
      )}
    </PageShell>
  )
}
