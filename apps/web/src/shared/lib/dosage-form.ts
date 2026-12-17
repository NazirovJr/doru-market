import type { TranslateFunction } from '@dorutj/i18n'

// Коды лекарственных форм каталога; значения вне списка (уже локализованные строки из выдачи поиска) отдаём как есть.
const KNOWN_DOSAGE_FORMS: ReadonlySet<string> = new Set([
  'tablet',
  'capsule',
  'injection',
  'ointment',
  'syrup',
  'drops',
  'suppository',
  'cream',
  'gel',
  'solution',
  'powder',
  'spray',
  'suspension',
  'patch',
])

export function formatDosageForm(dosageForm: string, t: TranslateFunction): string {
  const code = dosageForm.trim().toLowerCase()
  return KNOWN_DOSAGE_FORMS.has(code) ? t(`catalog.dosage_form.${code}`) : dosageForm
}
