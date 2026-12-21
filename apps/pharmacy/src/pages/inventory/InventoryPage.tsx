import { useState, type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { Tabs, type TabItem } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'
import { PointEditForm } from '@/features/inventory-manual/ui/PointEditForm'
import { ExcelImportDropzone } from '@/features/inventory-bulk/ui/ExcelImportDropzone'
import { useAuthStore } from '@/shared/api/auth-store'
import { canSaveInventory } from '@/shared/auth/inventory-permissions'
import { BulkEditGrid } from '@/features/inventory-bulk/ui/BulkEditGrid'
import { ChainPharmacyPicker } from '@/features/inventory-bulk/ui/ChainPharmacyPicker'
import { useInventoryPharmacyScope } from './use-inventory-pharmacy-scope'

type InventoryTab = 'point_edit' | 'bulk_edit'

const BulkEditPanel = ({ pharmacyId }: { readonly pharmacyId: string | null }): ReactElement => {
  return (
    <div className="flex flex-col gap-6" data-testid="inventory-bulk-edit-panel">
      <ExcelImportDropzone pharmacyId={pharmacyId} />
      <BulkEditGrid
        key={pharmacyId ?? 'token'}
        titleKey="pharmacy.inventory.bulk_edit.grid_title"
        pharmacyId={pharmacyId}
      />
    </div>
  )
}

/** Сетевой `pharmacy_admin` без выбранной аптеки видит подсказку, а не 400 от API. */
const ScopeHint = ({
  status,
  t,
}: {
  readonly status: 'loading' | 'needs_selection'
  readonly t: TranslateFunction
}): ReactElement => (
  <p role="status" data-testid="inventory-pharmacy-scope-hint" className="m-0 text-sm text-ink-muted">
    {t(
      status === 'loading'
        ? 'pharmacy.inventory.bulk_edit.pharmacy_loading'
        : 'pharmacy.inventory.bulk_edit.pharmacy_required_error',
    )}
  </p>
)

/** Фармацевт (`GET /inventory` ему разрешён, запись — нет): только список остатков, без форм ввода. */
const ReadOnlyInventory = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <section
      className="mx-auto flex w-full max-w-4xl flex-col gap-4 py-2 md:py-4"
      data-testid="inventory-readonly-page"
    >
      <p className="m-0 text-sm text-ink-muted" data-testid="inventory-readonly-note">
        {t('pharmacy.inventory.read_only.note')}
      </p>
      <BulkEditGrid titleKey="pharmacy.inventory.read_only.title" />
    </section>
  )
}

const InventoryPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const canSave = canSaveInventory(useAuthStore((state) => state.user?.role))
  const [tab, setTab] = useState<InventoryTab>('point_edit')
  const scope = useInventoryPharmacyScope()

  const tabs: TabItem[] = [
    { id: 'point_edit', label: t('pharmacy.inventory.tabs.point_edit') },
    { id: 'bulk_edit', label: t('pharmacy.inventory.tabs.bulk_edit') },
  ]

  if (!canSave) return <ReadOnlyInventory />

  return (
    <section
      className={`mx-auto flex w-full flex-col gap-4 py-2 md:py-4 ${tab === 'bulk_edit' ? 'max-w-4xl' : 'max-w-md'}`}
      data-testid="inventory-page"
    >
      <Tabs
        tabs={tabs}
        activeId={tab}
        onChange={(id) => {
          setTab(id as InventoryTab)
        }}
        aria-label={t('pharmacy.shell.nav.inventory')}
      />

      {scope.pharmacies.length > 0 ? (
        <ChainPharmacyPicker
          t={t}
          pharmacies={scope.pharmacies}
          value={scope.pharmacyId}
          onChange={scope.selectPharmacy}
        />
      ) : null}

      {scope.status === 'ready' ? (
        tab === 'point_edit' ? (
          <PointEditForm key={scope.pharmacyId ?? 'token'} pharmacyId={scope.pharmacyId} />
        ) : (
          <BulkEditPanel pharmacyId={scope.pharmacyId} />
        )
      ) : (
        <ScopeHint status={scope.status} t={t} />
      )}
    </section>
  )
}

export default InventoryPage
