// Случайный id браузера для продуктовой воронки (SRS-ADM-067): без персональных данных, не токен.
// `localStorage`, а не `sessionStorage`: аналог смотрят сегодня, а заказывают нередко завтра.

const STORAGE_KEY = 'dorutj.analytics-session'

let fallbackId: string | null = null

export function getAnalyticsSessionId(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (stored !== null && stored.length > 0) {
      return stored
    }
    const created = crypto.randomUUID()
    window.localStorage.setItem(STORAGE_KEY, created)
    return created
  } catch {
    // Хранилище запрещено настройками браузера — id живёт до перезагрузки страницы.
    fallbackId ??= crypto.randomUUID()
    return fallbackId
  }
}
