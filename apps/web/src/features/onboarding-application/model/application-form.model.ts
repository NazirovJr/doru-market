// Правила совпадают с `SubmitChainApplicationRequestSchema`/`SubmitPharmacyApplicationRequestSchema`
// (`@dorutj/contracts`): клиент показывает ошибки по полям, схемы остаются последним рубежом перед отправкой.

export interface ApplicationFormState {
  legalEntityName: string
  tinInn: string
  directorFullName: string
  contactPhone: string
  name: string
  addressText: string
  licenseNumber: string
  licenseExpiryDate: string
  pharmacistInChargeName: string
}

export type ApplicationField = keyof ApplicationFormState

export type ApplicationFormErrors = Partial<Record<ApplicationField, string>>

export const INITIAL_APPLICATION_STATE: ApplicationFormState = {
  legalEntityName: '',
  tinInn: '',
  directorFullName: '',
  contactPhone: '',
  name: '',
  addressText: '',
  licenseNumber: '',
  licenseExpiryDate: '',
  pharmacistInChargeName: '',
}

const TIN_INN_PATTERN = /^\d{9,20}$/u
const PHONE_PATTERN = /^\+992[3-9]\d{8}$/u
const LOCAL_DIGITS = /^\d{9}$/u
const WITH_CODE_DIGITS = /^992\d{9}$/u
const PHONE_SEPARATORS = /[\s()-]/gu

const REQUIRED_FIELDS: readonly ApplicationField[] = [
  'legalEntityName',
  'tinInn',
  'directorFullName',
  'contactPhone',
  'name',
  'addressText',
  'licenseNumber',
  'licenseExpiryDate',
  'pharmacistInChargeName',
]

const PREFIX = 'web.pharmacy_application.error.'

/** Для API: без пробелов/скобок/дефисов, 9 цифр или «992…» приводятся к `+992…`; прочий ввод остаётся как есть. */
export function normalizePhone(value: string): string {
  const cleaned = value.replace(PHONE_SEPARATORS, '')
  if (LOCAL_DIGITS.test(cleaned)) {
    return `+992${cleaned}`
  }
  return WITH_CODE_DIGITS.test(cleaned) ? `+${cleaned}` : cleaned
}

function validateField(field: ApplicationField, state: ApplicationFormState): string | undefined {
  const value = state[field].trim()
  if (value.length === 0) {
    return `${PREFIX}required`
  }
  if (field === 'tinInn' && !TIN_INN_PATTERN.test(value)) {
    return `${PREFIX}tin_inn`
  }
  if (field === 'contactPhone' && !PHONE_PATTERN.test(normalizePhone(value))) {
    return `${PREFIX}phone`
  }
  return undefined
}

/** Возвращает ключи i18n ошибок по полям; пустой объект — форма корректна. */
export function validateApplication(state: ApplicationFormState): ApplicationFormErrors {
  const errors: ApplicationFormErrors = {}
  for (const field of REQUIRED_FIELDS) {
    const message = validateField(field, state)
    if (message !== undefined) {
      errors[field] = message
    }
  }
  return errors
}
