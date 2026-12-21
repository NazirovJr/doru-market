import { describe, expect, it } from 'vitest'
import {
  INITIAL_APPLICATION_STATE,
  normalizePhone,
  validateApplication,
  type ApplicationFormState,
} from './application-form.model'

const VALID: ApplicationFormState = {
  legalEntityName: 'ООО Дору',
  tinInn: '123456789',
  directorFullName: 'Иванов Иван',
  contactPhone: '+992 90 123 45 67',
  name: 'Аптека №1',
  addressText: 'Душанбе, пр. Рудаки 1',
  licenseNumber: 'LIC-1',
  licenseExpiryDate: '2030-01-01',
  pharmacistInChargeName: 'Петров Пётр',
}

describe('validateApplication', () => {
  it('пустая форма — обязательность каждого поля', () => {
    const errors = validateApplication(INITIAL_APPLICATION_STATE)
    expect(Object.keys(errors)).toHaveLength(9)
    expect(errors.name).toBe('web.pharmacy_application.error.required')
  })

  it('корректная форма — без ошибок', () => {
    expect(validateApplication(VALID)).toEqual({})
  })

  it('ИНН — только цифры, 9-20 знаков', () => {
    expect(validateApplication({ ...VALID, tinInn: '12345' }).tinInn).toBe('web.pharmacy_application.error.tin_inn')
    expect(validateApplication({ ...VALID, tinInn: '12345678a' }).tinInn).toBe('web.pharmacy_application.error.tin_inn')
  })

  it('телефон — формат Таджикистана', () => {
    expect(validateApplication({ ...VALID, contactPhone: '12345' }).contactPhone).toBe(
      'web.pharmacy_application.error.phone',
    )
    expect(validateApplication({ ...VALID, contactPhone: '901234567' }).contactPhone).toBeUndefined()
    expect(validateApplication({ ...VALID, contactPhone: '992901234567' }).contactPhone).toBeUndefined()
    expect(validateApplication({ ...VALID, contactPhone: '+992 20 123 45 67' }).contactPhone).toBe(
      'web.pharmacy_application.error.phone',
    )
  })

  it('пробелы вместо значения считаются пустым', () => {
    expect(validateApplication({ ...VALID, name: '   ' }).name).toBe('web.pharmacy_application.error.required')
  })
})

describe('normalizePhone', () => {
  it('убирает пробелы, скобки и дефисы', () => {
    expect(normalizePhone('+992 (90) 123-45-67')).toBe('+992901234567')
  })

  it('добавляет +992 к 9 цифрам и к «992…»', () => {
    expect(normalizePhone('90 123 45 67')).toBe('+992901234567')
    expect(normalizePhone('992901234567')).toBe('+992901234567')
  })
})
