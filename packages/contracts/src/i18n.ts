// Контракт GET /api/v1/i18n/:locale (DTJ-437, SRS-API-058). Локали — те же, что `Locale` в packages/i18n.
import { z } from 'zod'

export const I18N_LOCALES = ['tj', 'ru', 'en'] as const
export const i18nLocaleParamSchema = z.enum(I18N_LOCALES)
export type I18nLocale = z.infer<typeof i18nLocaleParamSchema>

export interface I18nDictionaryResponseDto {
  readonly locale: I18nLocale
  readonly dictionary: Readonly<Record<string, string>>
}
