import { describe, expect, it } from 'vitest'
import { ValidationError } from '@dorutj/contracts'
import { GetI18nDictionaryUseCase } from './get-i18n-dictionary.use-case.js'

describe('GetI18nDictionaryUseCase', () => {
  it.each(['tj', 'ru', 'en'])('локаль %s → непустой словарь и стабильная версия', (locale) => {
    const useCase = new GetI18nDictionaryUseCase()
    const first = useCase.execute(locale)
    expect(first.body.locale).toBe(locale)
    expect(Object.keys(first.body.dictionary).length).toBeGreaterThan(0)
    expect(useCase.execute(locale).version).toBe(first.version)
  })

  it('версии разных локалей различаются', () => {
    const useCase = new GetI18nDictionaryUseCase()
    expect(useCase.execute('ru').version).not.toBe(useCase.execute('en').version)
  })

  it('неизвестная локаль → ValidationError (400), не 500', () => {
    expect(() => new GetI18nDictionaryUseCase().execute('de')).toThrow(ValidationError)
  })
})
