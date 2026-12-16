import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useT } from '@dorutj/i18n'
import { MedicineHeader } from './medicine-header'

const medicine = {
  id: '1',
  tradeName: 'Амоксициллин',
  innName: 'Амоксициллин',
  dosageForm: 'capsule',
  dosageStrength: '250 мг',
  manufacturerName: 'Фарм',
  manufacturerCountry: 'РТ',
  isPrescriptionRequired: false,
  description: null,
}

describe('MedicineHeader', () => {
  it.each([
    ['ru', 'капсулы'],
    ['en', 'capsules'],
    ['tj', 'капсула'],
  ] as const)('форма выпуска на %s переводится', (locale, label) => {
    render(<MedicineHeader medicine={medicine} t={useT(locale).t} />)

    expect(screen.getByTestId('medicine-header')).toHaveTextContent(`${label} 250 мг`)
    expect(screen.getByTestId('medicine-header')).not.toHaveTextContent('capsule ')
  })
})
