import { createHash } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { ValidationError, i18nLocaleParamSchema, type I18nDictionaryResponseDto } from '@dorutj/contracts'
import { getDictionary } from '@dorutj/i18n'

export interface I18nDictionaryResult {
  readonly body: I18nDictionaryResponseDto
  /** Хэш содержимого словаря — основа ETag: меняется ровно при изменении строк. */
  readonly version: string
}

@Injectable()
export class GetI18nDictionaryUseCase {
  // Словари статичны на время жизни процесса — хэш считаем один раз на локаль.
  private readonly cache = new Map<string, I18nDictionaryResult>()

  public execute(rawLocale: string): I18nDictionaryResult {
    const parsed = i18nLocaleParamSchema.safeParse(rawLocale)
    if (!parsed.success) {
      throw new ValidationError(`Unsupported locale: "${rawLocale}" (expected tj, ru or en)`, { locale: rawLocale })
    }
    const locale = parsed.data
    const cached = this.cache.get(locale)
    if (cached !== undefined) {
      return cached
    }
    const dictionary = getDictionary(locale)
    const version = createHash('sha256').update(JSON.stringify(dictionary)).digest('hex')
    const result: I18nDictionaryResult = { body: { locale, dictionary }, version }
    this.cache.set(locale, result)
    return result
  }
}
