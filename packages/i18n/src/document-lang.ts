/**
 * Синхронизация `<html lang>` с локалью интерфейса (WCAG 3.1.1): экранные читалки и браузерный
 * перевод выбирают язык по этому атрибуту. Тег — BCP-47 через `toIntlLocale` (`tj` → `tg`).
 * Вызывается провайдером локали каждого приложения при смене локали; в окружении без `document`
 * (SSR, node-тесты) ничего не делает. DOM-типы не нужны — достаточно структурного контракта.
 */
import { toIntlLocale } from './intl-locale.js'
import type { Locale } from './use-t.js'

interface LangTarget {
  lang: string
}

interface GlobalWithDocument {
  readonly document?: { readonly documentElement: LangTarget }
}

export function applyDocumentLang(locale: Locale, target?: LangTarget): void {
  const element = target ?? (globalThis as GlobalWithDocument).document?.documentElement
  if (element === undefined) {
    return
  }
  element.lang = toIntlLocale(locale)
}
