import { describe, expect, it } from 'vitest'
import { useT } from '@dorutj/i18n'
import { formatDosageForm } from './dosage-form'

describe('formatDosageForm', () => {
  it('переводит известный код формы выпуска на каждую локаль', () => {
    expect(formatDosageForm('tablet', useT('ru').t)).toBe('таблетки')
    expect(formatDosageForm('tablet', useT('en').t)).toBe('tablets')
    expect(formatDosageForm('tablet', useT('tj').t)).toBe('таблетка')
  })

  it('не различает регистр и пробелы вокруг кода', () => {
    expect(formatDosageForm(' Capsule ', useT('en').t)).toBe('capsules')
  })

  it('оставляет неизвестное значение без изменений', () => {
    expect(formatDosageForm('таблетки покрытые оболочкой', useT('ru').t)).toBe('таблетки покрытые оболочкой')
  })
})
