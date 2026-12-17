import type { ReactElement } from 'react'
import type { TranslateFunction } from '@dorutj/i18n'
import { Select } from '@dorutj/ui'

export interface ChainPharmacyPickerProps {
  readonly t: TranslateFunction
  readonly pharmacies: readonly { readonly id: string; readonly name: string }[]
  readonly value: string | null
  readonly disabled?: boolean
  readonly onChange: (pharmacyId: string) => void
}

/** Выбор аптеки сети для сетевого `pharmacy_admin` (токен без `pharmacyId`) — общий для всех вкладок остатков. */
export const ChainPharmacyPicker = (props: ChainPharmacyPickerProps): ReactElement => (
  <div data-testid="inventory-pharmacy-picker">
    <Select
      label={props.t('pharmacy.inventory.bulk_edit.pharmacy_label')}
      placeholder={props.t('pharmacy.inventory.bulk_edit.pharmacy_placeholder')}
      options={props.pharmacies.map((pharmacy) => ({ value: pharmacy.id, label: pharmacy.name }))}
      value={props.value}
      disabled={props.disabled ?? false}
      onChange={props.onChange}
    />
  </div>
)
