import type { ReactElement } from 'react'
import { Input } from '@dorutj/ui'
import type { TranslateFunction } from '@dorutj/i18n'
import type {
  ApplicationField,
  ApplicationFormErrors,
  ApplicationFormState,
} from '../model/application-form.model'

type FieldType = 'text' | 'tel' | 'date'

interface FieldSpec {
  readonly field: ApplicationField
  readonly labelKey: string
  readonly type: FieldType
  readonly autoComplete?: string
  readonly placeholder?: string
}

const P = 'web.pharmacy_application.'

export const LEGAL_FIELDS: readonly FieldSpec[] = [
  { field: 'legalEntityName', labelKey: `${P}field.legal_entity_name`, type: 'text', autoComplete: 'organization' },
  { field: 'tinInn', labelKey: `${P}field.tin_inn`, type: 'text' },
  { field: 'directorFullName', labelKey: `${P}field.director`, type: 'text', autoComplete: 'name' },
  { field: 'contactPhone', labelKey: `${P}field.phone`, type: 'tel', autoComplete: 'tel', placeholder: '+992 XX XXX XX XX' },
]

export const PHARMACY_FIELDS: readonly FieldSpec[] = [
  { field: 'name', labelKey: `${P}field.name`, type: 'text' },
  { field: 'addressText', labelKey: `${P}field.address`, type: 'text', autoComplete: 'street-address' },
  { field: 'licenseNumber', labelKey: `${P}field.license_number`, type: 'text' },
  { field: 'licenseExpiryDate', labelKey: `${P}field.license_expiry`, type: 'date' },
  { field: 'pharmacistInChargeName', labelKey: `${P}field.pharmacist`, type: 'text' },
]

export interface FieldGroupProps {
  readonly titleKey: string
  readonly fields: readonly FieldSpec[]
  readonly state: ApplicationFormState
  readonly errors: ApplicationFormErrors
  readonly disabled: boolean
  readonly t: TranslateFunction
  readonly onChange: (field: ApplicationField, value: string) => void
}

export const FieldGroup = ({ titleKey, fields, state, errors, disabled, t, onChange }: FieldGroupProps): ReactElement => (
  <fieldset className="flex min-w-0 flex-col gap-4 rounded-md border border-line p-4" disabled={disabled}>
    <legend className="px-2 text-base font-semibold text-ink">{t(titleKey)}</legend>
    {fields.map(({ field, labelKey, type, autoComplete, placeholder }) => {
      const errorKey = errors[field]
      return (
        <Input
          key={field}
          label={t(labelKey)}
          type={type}
          value={state[field]}
          autoComplete={autoComplete}
          placeholder={placeholder}
          data-testid={`pharmacy-application-${field}`}
          style={{ width: '100%' }}
          {...(errorKey === undefined ? {} : { error: t(errorKey) })}
          onChange={(event) => {
            onChange(field, event.target.value)
          }}
        />
      )
    })}
  </fieldset>
)
